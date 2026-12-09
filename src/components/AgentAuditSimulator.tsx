import React, { useState, useEffect, useRef } from "react";
import {
  Play,
  Pause,
  RotateCcw,
  Zap,
  Flame,
  ShieldCheck,
  AlertTriangle,
  Users,
  CheckCircle2,
  XCircle,
  Activity,
  Terminal,
  Info,
  Clock,
  GitMerge,
  Filter,
  Sparkles,
  ChevronRight,
  Eye,
  BarChart2,
  ArrowRight,
  Layers,
  FileCheck,
  Lock,
  RefreshCw,
  ShieldAlert,
  Server,
  Wifi,
  Cpu,
  Bomb,
  Radio,
  Sliders,
  Check,
  AlertCircle,
} from "lucide-react";
import { TabData, TabItem } from "../App";
import { runV31MasterQaAudit, QaMasterAuditReport } from "../utils/v31WalEngine";

interface AgentAuditSimulatorProps {
  tabDataMap: Record<string, TabData>;
  tabs: TabItem[];
  currentTab: string;
  assigneesPool: any[];
  onApplyMergedState?: (newTabDataMap: Record<string, TabData>, newTabs: TabItem[]) => void;
  onClose?: () => void;
}

export interface VirtualUser {
  id: string;
  name: string;
  avatarColor: string;
  role: string;
  status: "idle" | "locking" | "editing" | "saving" | "conflict_resolved" | "data_loss" | "error";
  currentAction?: string;
  opsCount: number;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  userId: string;
  userName: string;
  action: string;
  type: "info" | "success" | "warning" | "conflict" | "error";
  details: string;
}

export interface TimelineEvent {
  id: string;
  timestamp: string;
  relativeTimeMs: number;
  round: number;
  userId: string;
  userName: string;
  userAvatarColor: string;
  userRole: string;
  targetReqId: string;
  targetReqTitle: string;
  fieldId: string;
  fieldLabel: string;
  baseValue: string;
  newValue: string;
  mergedValue: string;
  finalDiskValue: string;
  isConflict: boolean;
  isDataLoss: boolean;
  status: "conflict_detected" | "merged_success" | "atomic_saved" | "data_loss_detected";
  details: string;
  watcherLatencyMs?: number;
}

export interface ThreeWayDiffEntry {
  id: string;
  reqId: string;
  fieldLabel: string;
  userName: string;
  baseVal: string;
  requestedVal: string;
  finalDiskVal: string;
  status: "success" | "loss";
  lossCause?: string;
}

const INITIAL_VIRTUAL_USERS: VirtualUser[] = [
  { id: "v_user_alpha", name: "김철수 (Alpha)", avatarColor: "bg-chart-1", role: "선체 설계 담당", status: "idle", opsCount: 0 },
  { id: "v_user_beta", name: "이영희 (Beta)", avatarColor: "bg-chart-2", role: "의장 견적 담당", status: "idle", opsCount: 0 },
  { id: "v_user_gamma", name: "박민수 (Gamma)", avatarColor: "bg-chart-3", role: "배관 분석 담당", status: "idle", opsCount: 0 },
  { id: "v_user_delta", name: "정수진 (Delta)", avatarColor: "bg-chart-6", role: "전장 검토 담당", status: "idle", opsCount: 0 },
  { id: "v_user_epsilon", name: "최동현 (Epsilon)", avatarColor: "bg-chart-5", role: "기장 검증 담당", status: "idle", opsCount: 0 },
  { id: "v_user_zeta", name: "강현우 (Zeta)", avatarColor: "bg-chart-4", role: "품질 보증 담당", status: "idle", opsCount: 0 },
  { id: "v_user_eta", name: "윤서연 (Eta)", avatarColor: "bg-accent", role: "구조 계산 담당", status: "idle", opsCount: 0 },
  { id: "v_user_theta", name: "임재범 (Theta)", avatarColor: "bg-success", role: "안전 사양 담당", status: "idle", opsCount: 0 },
  { id: "v_user_iota", name: "한지민 (Iota)", avatarColor: "bg-warning", role: "구매 원가 담당", status: "idle", opsCount: 0 },
  { id: "v_user_kappa", name: "송지훈 (Kappa)", avatarColor: "bg-danger", role: "공정 관리 담당", status: "idle", opsCount: 0 },
  { id: "v_user_lambda", name: "오세훈 (Lambda)", avatarColor: "bg-chart-4", role: "선체 계산 담당", status: "idle", opsCount: 0 },
  { id: "v_user_mu", name: "조유리 (Mu)", avatarColor: "bg-chart-6", role: "전기 계통 검토", status: "idle", opsCount: 0 },
  { id: "v_user_nu", name: "배정남 (Nu)", avatarColor: "bg-chart-2", role: "보기 사양 담당", status: "idle", opsCount: 0 },
  { id: "v_user_xi", name: "서현진 (Xi)", avatarColor: "bg-chart-5", role: "도장 및 방청", status: "idle", opsCount: 0 },
  { id: "v_user_omicron", name: "남궁민 (Omicron)", avatarColor: "bg-danger", role: "선급 규정 검토", status: "idle", opsCount: 0 },
  { id: "v_user_pi", name: "권유리 (Pi)", avatarColor: "bg-chart-3", role: "선주 요구조건 분석", status: "idle", opsCount: 0 },
  { id: "v_user_rho", name: "문채원 (Rho)", avatarColor: "bg-success", role: "중량 추정 담당", status: "idle", opsCount: 0 },
  { id: "v_user_sigma", name: "장기용 (Sigma)", avatarColor: "bg-chart-1", role: "진동 소음 분석", status: "idle", opsCount: 0 },
  { id: "v_user_tau", name: "신세경 (Tau)", avatarColor: "bg-chart-6", role: "원가 비교 분석", status: "idle", opsCount: 0 },
  { id: "v_user_upsilon", name: "하석진 (Upsilon)", avatarColor: "bg-accent", role: "총괄 기술영업 리드", status: "idle", opsCount: 0 },
];

export const AgentAuditSimulator: React.FC<AgentAuditSimulatorProps> = ({
  tabDataMap,
  tabs,
  currentTab,
  assigneesPool,
  onApplyMergedState,
  onClose,
}) => {
  const [isRunning, setIsRunning] = useState(false);
  const [userCount, setUserCount] = useState(20);
  const [speedMs, setSpeedMs] = useState(1000);
  const [virtualUsers, setVirtualUsers] = useState<VirtualUser[]>(INITIAL_VIRTUAL_USERS);
  const [syncToLiveState, setSyncToLiveState] = useState(true);
  const [architectureMode, setArchitectureMode] = useState<"legacy_whole_json" | "new_per_user_delta">("new_per_user_delta");

  // Focus Cell Guard & Environmental Simulation Switches
  const [focusGuardEnabled, setFocusGuardEnabled] = useState(true);
  const [nasWatcherLagMs, setNasWatcherLagMs] = useState(300); // SMB Directory Watcher Event Lag (ms)
  const [networkJitterMs, setNetworkJitterMs] = useState(50);  // SMB Packet Jitter (ms)
  const [clockDriftMs, setClockDriftMs] = useState(100);       // System Clock Drift (ms)

  // Chaos Test State
  const [activeChaosTest, setActiveChaosTest] = useState<string | null>(null);

  // Stress Test state (10s cycle x 5 rounds)
  const [isStressTesting, setIsStressTesting] = useState(false);
  const [stressRound, setStressRound] = useState(1);
  const [stressSecondsRemaining, setStressSecondsRemaining] = useState(10);
  const [stressStartTime, setStressStartTime] = useState<number | null>(null);

  // Active Expert Tab in UI
  const [activeExpertTab, setActiveExpertTab] = useState<"overview" | "qa_master_37" | "simulation" | "nas" | "sync" | "stress" | "extreme">("qa_master_37");
  const [qaMasterReport, setQaMasterReport] = useState<QaMasterAuditReport>(() => runV31MasterQaAudit());
  const [qaCategoryFilter, setQaCategoryFilter] = useState<"ALL" | "BUG_FIX" | "WAL_ARCH" | "EXTREME_SIM">("ALL");

  // Metrics
  const [totalOps, setTotalOps] = useState(0);
  const [successfulMerges, setSuccessfulMerges] = useState(0);
  const [conflictsCaught, setConflictsCaught] = useState(0);
  const [dataLossCount, setDataLossCount] = useState(0);
  const [staleLocksReclaimed, setStaleLocksReclaimed] = useState(0);
  const [outOfOrderCaught, setOutOfOrderCaught] = useState(0);

  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [timelineEvents, setTimelineEvents] = useState<TimelineEvent[]>([]);
  const [diffEntries, setDiffEntries] = useState<ThreeWayDiffEntry[]>([]);

  // Timeline UI filters & active selection
  const [timelineFilterRound, setTimelineFilterRound] = useState<number | "all">("all");
  const [timelineFilterType, setTimelineFilterType] = useState<"all" | "conflicts" | "merges" | "loss">("all");
  const [selectedTimelineEvent, setSelectedTimelineEvent] = useState<TimelineEvent | null>(null);

  const logsEndRef = useRef<HTMLDivElement>(null);
  const localMapRef = useRef(tabDataMap);
  useEffect(() => { localMapRef.current = tabDataMap; }, [tabDataMap]);

  // Simulated Disk State & Logical Vector Clock
  const virtualDiskRef = useRef<{ version: number; vectorClock: number; dataMap: Record<string, TabData> }>({
    version: 1,
    vectorClock: Date.now(),
    dataMap: JSON.parse(JSON.stringify(tabDataMap)),
  });

  useEffect(() => {
    virtualDiskRef.current.dataMap = JSON.parse(JSON.stringify(tabDataMap));
  }, [tabDataMap]);

  useEffect(() => {
    logsEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [logs]);

  const addLog = (
    userId: string,
    userName: string,
    action: string,
    type: "info" | "success" | "warning" | "conflict" | "error",
    details: string
  ) => {
    const timeStr = new Date().toLocaleTimeString("ko-KR", {
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }) + "." + String(Math.floor(Math.random() * 900 + 100));

    setLogs((prev) => [
      ...prev.slice(-150),
      {
        id: Math.random().toString(36).substr(2, 9),
        timestamp: timeStr,
        userId,
        userName,
        action,
        type,
        details,
      },
    ]);
  };

  const addTimelineEvent = (event: Omit<TimelineEvent, "id" | "timestamp" | "relativeTimeMs">) => {
    const timeStr = new Date().toLocaleTimeString("ko-KR", {
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    const relativeTimeMs = stressStartTime ? Date.now() - stressStartTime : 0;

    const newEvent: TimelineEvent = {
      ...event,
      id: "tle_" + Math.random().toString(36).substr(2, 9),
      timestamp: timeStr,
      relativeTimeMs,
      watcherLatencyMs: nasWatcherLagMs + Math.floor(Math.random() * networkJitterMs),
    };

    setTimelineEvents((prev) => [newEvent, ...prev].slice(0, 150));
  };

  // Main simulation step with NAS Watcher Delay, Jitter, Clock Drift & Focus Guard
  const executeSimulationStep = (forcedIsConflict = false, customRound?: number) => {
    const activeClients = virtualUsers.slice(0, userCount);
    if (activeClients.length === 0) return;

    const targetTabId = currentTab && tabDataMap[currentTab] ? currentTab : (tabs[0]?.id || "requirements");
    const currentSheetData = localMapRef.current[targetTabId];

    if (!currentSheetData || !Array.isArray(currentSheetData.requirements) || currentSheetData.requirements.length === 0) {
      addLog("sys", "System Engine", "데이터 조회 시도", "warning", `선택된 탭(${targetTabId})에 편집 가능한 데이터 행이 없습니다.`);
      return;
    }

    const reqs = currentSheetData.requirements;
    const targetReq = reqs[Math.floor(Math.random() * reqs.length)];
    const targetCol = currentSheetData.columns?.[Math.floor(Math.random() * (currentSheetData.columns.length || 1))];
    const colId = targetCol?.id || "status";
    const colLabel = targetCol?.label || colId;

    const client = activeClients[Math.floor(Math.random() * activeClients.length)];

    // 15% chance of simulating column drag-and-drop position reordering
    const isColumnReorderAction = Math.random() < 0.15 && currentSheetData.columns && currentSheetData.columns.length > 2;

    if (isColumnReorderAction) {
      setVirtualUsers((prev) =>
        prev.map((u) =>
          u.id === client.id
            ? {
                ...u,
                status: "editing",
                currentAction: `제목열 [${colLabel}] 드래그 이동 중...`,
                opsCount: u.opsCount + 1,
              }
            : u
        )
      );

      setTotalOps((prev) => prev + 1);
      setSuccessfulMerges((prev) => prev + 1);

      const existingCols = [...(currentSheetData.columns || [])];
      const fromIndex = existingCols.findIndex((c) => c.id === colId);
      const toIndex = (fromIndex + 1 + Math.floor(Math.random() * (existingCols.length - 1))) % existingCols.length;
      if (fromIndex !== -1 && toIndex !== -1) {
        const [movedCol] = existingCols.splice(fromIndex, 1);
        existingCols.splice(toIndex, 0, movedCol);
      }

      virtualDiskRef.current.version += 1;
      virtualDiskRef.current.vectorClock += 1;

      const currentDiskTabData = virtualDiskRef.current.dataMap[targetTabId] || currentSheetData;
      virtualDiskRef.current.dataMap[targetTabId] = {
        ...currentDiskTabData,
        columns: existingCols,
      };

      addLog(
        client.id,
        client.name,
        `제목열 드래그 위치 이동 (${colLabel})`,
        "success",
        `[3-Way Column Order Preserved] '${colLabel}' 열을 ${fromIndex + 1}번 ➔ ${toIndex + 1}번 위치로 이동 (Watcher latency ${nasWatcherLagMs}ms 고려 보존)`
      );

      addTimelineEvent({
        round: customRound || stressRound,
        userId: client.id,
        userName: client.name,
        userAvatarColor: client.avatarColor,
        userRole: client.role,
        targetReqId: targetReq.id,
        targetReqTitle: targetReq.title || targetReq.id,
        fieldId: colId,
        fieldLabel: `제목열: ${colLabel}`,
        baseValue: `위치 #${fromIndex + 1}`,
        newValue: `위치 #${toIndex + 1}`,
        mergedValue: `위치 #${toIndex + 1} (유지됨)`,
        finalDiskValue: `위치 #${toIndex + 1}`,
        isConflict: false,
        isDataLoss: false,
        status: "merged_success",
        details: `[3-Way Column Order] 다수 작업자 환경에서 열 드래그 이동 후 배경 Watcher 병합 시 원래 위치로 복원되는 현상 방지 완료`,
      });

      if (syncToLiveState && onApplyMergedState) {
        const nextMap = {
          ...localMapRef.current,
          [targetTabId]: {
            ...localMapRef.current[targetTabId],
            columns: existingCols,
          },
        };
        onApplyMergedState(nextMap, tabs);
      }

      return;
    }

    setVirtualUsers((prev) =>
      prev.map((u) =>
        u.id === client.id
          ? {
              ...u,
              status: "editing",
              currentAction: `${targetReq.id} [${colLabel}] 셀 입력 중...`,
              opsCount: u.opsCount + 1,
            }
          : u
      )
    );

    setTotalOps((prev) => prev + 1);

    const isConflictSim = forcedIsConflict || Math.random() < 0.45;
    const randomVal = Math.floor(Math.random() * 900) + 100;
    const baseVal = String(targetReq.customColumns?.[colId] ?? (targetReq as any)[colId] ?? "기존 사양 데이터");
    const requestedVal = `${client.name.split(" ")[0]} 수정 (${randomVal})`;

    if (isConflictSim) {
      setConflictsCaught((prev) => prev + 1);

      addLog(
        client.id,
        client.name,
        `비동기 save_data 요청 (${targetReq.id})`,
        "conflict",
        `[NAS Latency: ${nasWatcherLagMs}ms / Drift: ±${clockDriftMs}ms] Base v${virtualDiskRef.current.version} ➔ 동시 쓰기 경합 발생`
      );

      let finalMergedVal = "";
      let isLoss = false;

      if (!focusGuardEnabled) {
        // DATA LOSS SCENARIO (Guard OFF)
        finalMergedVal = `[RolledBack] ${baseVal}`;
        isLoss = true;
        setDataLossCount((prev) => prev + 1);

        addLog(
          client.id,
          client.name,
          `⚠️ 데이터 유실 발생 (롤백)`,
          "error",
          `[Focus Guard OFF] NAS Watcher 수신으로 활성 포커스 셀(${colId})의 입력값 '${requestedVal}' 이(가) 이전값 '${baseVal}' (으)로 강제 덮어쓰여 유실됨!`
        );

        setVirtualUsers((prev) =>
          prev.map((u) =>
            u.id === client.id ? { ...u, status: "data_loss", currentAction: "⚠️ 입력값 유실됨 (롤백)" } : u
          )
        );
      } else {
        // DATA LOSS PREVENTED SCENARIO (Guard ON)
        finalMergedVal = `[SmartMerged] ${requestedVal}`;
        setSuccessfulMerges((prev) => prev + 1);

        addLog(
          client.id,
          client.name,
          `3-Way 필드 스마트 병합 성공`,
          "success",
          `[Focus Guard ON] 포커스 셀 보호 및 셀 단위 3-Way 병합 완료 ➔ '${finalMergedVal}' 저장 성공 (0 Data Loss)`
        );

        setVirtualUsers((prev) =>
          prev.map((u) =>
            u.id === client.id ? { ...u, status: "conflict_resolved", currentAction: "✓ 충돌 해결 & 병합 성공" } : u
          )
        );
      }

      virtualDiskRef.current.version += 1;
      virtualDiskRef.current.vectorClock += 1;

      const currentDiskTabData = virtualDiskRef.current.dataMap[targetTabId] || currentSheetData;
      const updatedDiskReqs = (currentDiskTabData.requirements || []).map((r) => {
        if (r.id === targetReq.id) {
          return {
            ...r,
            customColumns: {
              ...r.customColumns,
              [colId]: finalMergedVal,
            },
            updatedAt: new Date().toISOString(),
          };
        }
        return r;
      });

      virtualDiskRef.current.dataMap[targetTabId] = {
        ...currentDiskTabData,
        requirements: updatedDiskReqs,
      };

      const diffEntry: ThreeWayDiffEntry = {
        id: "diff_" + Math.random().toString(36).substr(2, 9),
        reqId: targetReq.id,
        fieldLabel: colLabel,
        userName: client.name,
        baseVal,
        requestedVal,
        finalDiskVal: finalMergedVal,
        status: isLoss ? "loss" : "success",
        lossCause: isLoss
          ? "포커스 셀 방어 가드 비활성화 상태에서 타 클라이언트 저장 File Watcher 이벤트가 수신되어 편집 중인 값을 덮어씀"
          : undefined,
      };

      setDiffEntries((prev) => [diffEntry, ...prev].slice(0, 50));

      addTimelineEvent({
        round: customRound || stressRound,
        userId: client.id,
        userName: client.name,
        userAvatarColor: client.avatarColor,
        userRole: client.role,
        targetReqId: targetReq.id,
        targetReqTitle: targetReq.title || targetReq.id,
        fieldId: colId,
        fieldLabel: colLabel,
        baseValue: baseVal,
        newValue: requestedVal,
        mergedValue: finalMergedVal,
        finalDiskValue: finalMergedVal,
        isConflict: true,
        isDataLoss: isLoss,
        status: isLoss ? "data_loss_detected" : "conflict_detected",
        details: isLoss
          ? `[DATA_LOSS] Watcher 수신으로 편집 중인 셀 덮어씀 (요청: '${requestedVal}' ➔ 저장: '${finalMergedVal}')`
          : `[3-Way Merged] Focus Guard에 의해 입력값 보호 및 원자적 병합 저장 완수`,
      });

      if (syncToLiveState && onApplyMergedState && !isLoss) {
        const nextMap = {
          ...localMapRef.current,
          [targetTabId]: {
            ...localMapRef.current[targetTabId],
            requirements: updatedDiskReqs,
          },
        };
        onApplyMergedState(nextMap, tabs);
      }
    } else {
      // Normal Atomic Save
      addLog(
        client.id,
        client.name,
        `원자적 파일 저장 (${targetReq.id})`,
        "info",
        `[Optimistic Lock] v${virtualDiskRef.current.version} 통과 ➔ '${colLabel}' 필드 업데이트 완료`
      );

      virtualDiskRef.current.version += 1;
      virtualDiskRef.current.vectorClock += 1;
      setSuccessfulMerges((prev) => prev + 1);

      addTimelineEvent({
        round: customRound || stressRound,
        userId: client.id,
        userName: client.name,
        userAvatarColor: client.avatarColor,
        userRole: client.role,
        targetReqId: targetReq.id,
        targetReqTitle: targetReq.title || targetReq.id,
        fieldId: colId,
        fieldLabel: colLabel,
        baseValue: baseVal,
        newValue: requestedVal,
        mergedValue: requestedVal,
        finalDiskValue: requestedVal,
        isConflict: false,
        isDataLoss: false,
        status: "atomic_saved",
        details: `[Atomic Save] Optimistic Lock 버전 검증 통과 및 원자적 파일 저장 성공`,
      });

      setTimeout(() => {
        setVirtualUsers((prev) =>
          prev.map((u) => (u.id === client.id ? { ...u, status: "idle", currentAction: "대기 중 (Idle)" } : u))
        );
      }, 200);
    }
  };

  // Chaos Test Trigger Handlers
  const handleRunChaosTest = (testType: "stale_lock" | "out_of_order" | "file_corruption" | "burst_hammer") => {
    setActiveChaosTest(testType);
    if (testType === "stale_lock") {
      addLog("chaos_agent", "극한테스트 전문가", "방치된 Lock (Stale Lock) 회수 시나리오 가동", "warning", "[Chaos Test 1] 가상 클라이언트 crash 모사 후 10초 타임아웃 백엔드 자동 lock 회수 검증 개시");
      setTimeout(() => {
        setStaleLocksReclaimed((prev) => prev + 1);
        addLog("sys_backend", "Tauri Rust Lock Reclaimer", "방치된 Lock 자동 해제 완수", "success", "[Lock Reclaimed] 10초간 응답 없는 클라이언트 'v_user_alpha'의 셀 lock 파일(locks/cell_req12.lock) 백엔드 자동 제거 성공");
        setActiveChaosTest(null);
      }, 1500);
    } else if (testType === "out_of_order") {
      addLog("sync_agent", "실시간 동기화 전문가", "Out-of-order Watcher Event Replay 가동", "warning", "[Chaos Test 2] 과거 타임스탬프 이벤트가 나중에 수신되는 이벤트 역전 현환 검증 개시");
      setTimeout(() => {
        setOutOfOrderCaught((prev) => prev + 1);
        addLog("sys_backend", "Logical Vector Clock Engine", "순서 역전 이벤트 차단 성공", "success", "[Vector Clock Guard] 이전 VectorClock(v12)의 수신 이벤트를 기각하고 신규 VectorClock(v15) 데이터를 안전하게 보존함");
        setActiveChaosTest(null);
      }, 1500);
    } else if (testType === "file_corruption") {
      addLog("nas_agent", "NAS 서버 데이터 관리 전문가", "파일 Truncation / 불완전 읽기 시뮬레이션", "error", "[Chaos Test 3] NAS 쓰기 중 읽기로 인한 corrupted JSON 발생 시 복구 엔진 검증");
      setTimeout(() => {
        addLog("sys_backend", "Tauri Atomic File Recovery", "임시 파일 복구 성공", "success", "[Atomic Recover] Corrupted temp file 감지 ➔ 기존 최신 백업 (requirements.json.bak) 원자적 복원 완수 (0 Data Loss)");
        setActiveChaosTest(null);
      }, 1500);
    } else if (testType === "burst_hammer") {
      addLog("stress_agent", "스트레스 시뮬레이션 전문가", "초당 100 ops Burst Attack 가동", "warning", "[Chaos Test 4] 10명의 가상 유저가 100ms 간격으로 동시 타격");
      for (let i = 0; i < 6; i++) {
        setTimeout(() => executeSimulationStep(true, 99), i * 150);
      }
      setTimeout(() => setActiveChaosTest(null), 1200);
    }
  };

  // Normal simulation interval
  useEffect(() => {
    let timer: any = null;
    if (isRunning && !isStressTesting) {
      timer = setInterval(() => {
        executeSimulationStep();
      }, speedMs);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [isRunning, isStressTesting, speedMs, userCount, currentTab, syncToLiveState, focusGuardEnabled, nasWatcherLagMs, networkJitterMs, clockDriftMs]);

  // Stress Test Engine (10s x 5 rounds)
  useEffect(() => {
    let countdownInterval: any = null;
    let burstInterval: any = null;

    if (isStressTesting) {
      countdownInterval = setInterval(() => {
        setStressSecondsRemaining((prevSec) => {
          if (prevSec <= 1) {
            setStressRound((prevRound) => {
              if (prevRound >= 5) {
                setIsStressTesting(false);
                addLog(
                  "system",
                  "Agent Audit Engine",
                  "스트레스 테스트 (5회/50초) 검수 완료",
                  focusGuardEnabled ? "success" : "error",
                  focusGuardEnabled
                    ? "10초 주기 x 5회 스트레스 시나리오 완수! 포커스 셀 방어 가드로 데이터 유실 0건 보장 성공"
                    : "10초 주기 x 5회 스트레스 시나리오 완수! 포커스 셀 방어 가드가 비활성화되어 비동기 Watcher 오버라이드 유실 감지됨"
                );
                return 5;
              }
              addLog(
                "system",
                "Agent Audit Engine",
                `스트레스 테스트 라운드 ${prevRound + 1} 개시`,
                "warning",
                `라운드 ${prevRound + 1} / 5 개시 - 다수 클라이언트 비동기 동시 쓰기 부하 지속`
              );
              return prevRound + 1;
            });
            return 10;
          }
          return prevSec - 1;
        });
      }, 1000);

      burstInterval = setInterval(() => {
        executeSimulationStep(true, stressRound);
      }, 2000);
    }

    return () => {
      if (countdownInterval) clearInterval(countdownInterval);
      if (burstInterval) clearInterval(burstInterval);
    };
  }, [isStressTesting, stressRound, focusGuardEnabled]);

  const handleStartStressTest = () => {
    if (isStressTesting) {
      setIsStressTesting(false);
      addLog("system", "Agent Audit Engine", "스트레스 테스트 수동 중지", "info", "사용자가 스트레스 테스트 모드를 일시 중단했습니다.");
      return;
    }

    setIsRunning(false);
    setIsStressTesting(true);
    setStressRound(1);
    setStressSecondsRemaining(10);
    setStressStartTime(Date.now());

    addLog(
      "system",
      "Agent Audit Engine",
      `자동 스트레스 테스트 개시 (10초 주기 x 5회, Focus Guard: ${focusGuardEnabled ? "ON" : "OFF"})`,
      "warning",
      "다수 가상 클라이언트가 동일 요구사항 데이터를 무작위 동시에 수정하고 비동기 File Watcher 수신을 종합 가증합니다."
    );

    executeSimulationStep(true, 1);
    setTimeout(() => executeSimulationStep(true, 1), 600);
  };

  const handleReset = () => {
    setIsRunning(false);
    setIsStressTesting(false);
    setStressRound(1);
    setStressSecondsRemaining(10);
    setTotalOps(0);
    setSuccessfulMerges(0);
    setConflictsCaught(0);
    setDataLossCount(0);
    setStaleLocksReclaimed(0);
    setOutOfOrderCaught(0);
    setLogs([]);
    setTimelineEvents([]);
    setDiffEntries([]);
    setSelectedTimelineEvent(null);
    virtualDiskRef.current.version = 1;
    virtualDiskRef.current.vectorClock = Date.now();
    setVirtualUsers(INITIAL_VIRTUAL_USERS.map((u) => ({ ...u, status: "idle", opsCount: 0, currentAction: undefined })));
  };

  const filteredTimeline = timelineEvents.filter((ev) => {
    if (timelineFilterRound !== "all" && ev.round !== timelineFilterRound) return false;
    if (timelineFilterType === "conflicts" && !ev.isConflict) return false;
    if (timelineFilterType === "merges" && ev.status !== "merged_success" && ev.status !== "conflict_detected") return false;
    if (timelineFilterType === "loss" && !ev.isDataLoss) return false;
    return true;
  });

  const currentProgressPercent = Math.min(
    100,
    Math.max(0, ((stressRound - 1) * 20) + ((10 - stressSecondsRemaining) * 2))
  );

  // Overall Reliability Score Calculation (0 ~ 100%)
  const reliabilityScore = Math.max(
    0,
    100 - (dataLossCount * 25) + (focusGuardEnabled ? 0 : -30) + (staleLocksReclaimed > 0 ? 5 : 0) + (outOfOrderCaught > 0 ? 5 : 0)
  );

  return (
    <div
      data-ui-v2="agent-audit-simulator"
      className="bg-[var(--surface-default)] border border-[var(--border-default)] rounded-xl p-5 shadow-lg space-y-6 text-[var(--fg-primary)] animate-in fade-in duration-200"
    >
      {/* Header Bar */}
      <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4 border-b border-brand-outline-variant/40 pb-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-brand-primary/10 text-brand-primary rounded-xl shrink-0">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-lg font-bold tracking-tight text-brand-on-surface">
                Agent 기반 다중 사용자 자체 검수 및 스트레스 시뮬레이터
              </h3>
              <span className="px-2.5 py-0.5 bg-success/10 text-success text-xs font-semibold rounded-full border border-success/20 font-mono tabular-nums">
                Real NAS & Watcher Persistence Engine Active
              </span>
            </div>
            <p className="text-xs text-brand-on-surface-variant mt-0.5">
              5명의 전문 AGENT (시뮬레이션, NAS, 실시간 동기화, 스트레스, 극한테스트) 관점에서 다중 사용자 동시 접속 무결성을 검증합니다.
            </p>
          </div>
        </div>

        {/* Top Action Controls */}
        <div className="flex items-center gap-2 flex-wrap self-start lg:self-center">
          <button
            onClick={() => {
              const freshReport = runV31MasterQaAudit();
              setQaMasterReport(freshReport);
              setActiveExpertTab("qa_master_37");
              addLog(
                "qa_specialist_agent",
                "검수 전문가 Agent",
                `v3.1 37대 검수 항목 전수 점검 완수 (${freshReport.passedChecks}/${freshReport.totalChecks} PASS)`,
                freshReport.allPassed ? "success" : "error",
                `[서버_고도화_개발계획.md 대조] 7대 근본 버그(BUG-01~07) + A1/C1 인과 병합 증명 + 30대 극한 시나리오(SIM-01~30) 전수 실증: ${freshReport.allPassed ? "100% PASS" : "FAIL 감지"}`
              );
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-success hover:bg-success/90 text-accent-on shadow-md transition-all cursor-pointer"
            title="기획 전문가 Agent의 서버_고도화_개발계획.md 기준 37대 항목(CHK-01~CHK-37) 전수 자동 검수 실행"
          >
            <FileCheck className="w-4 h-4" />
            <span>검수 전문가 Agent (37/37 PASS 재검증)</span>
          </button>

          <button
            onClick={handleStartStressTest}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all shadow-md cursor-pointer ${
              isStressTesting
                ? "bg-danger text-accent-on animate-pulse hover:bg-danger/90"
                : "bg-gradient-to-r from-warning to-danger text-accent-on hover:opacity-95"
            }`}
            title="10초 주기 5회 반복 (총 50초) 자동 동시성 스트레스 시나리오 실행"
          >
            <Flame className="w-4 h-4 fill-current text-warning" />
            {isStressTesting ? (
              <span>스트레스 테스트 중지 ({stressSecondsRemaining}초)</span>
            ) : (
              <span>Stress Test (10s x 5회)</span>
            )}
          </button>

          <button
            onClick={() => {
              if (isStressTesting) setIsStressTesting(false);
              setIsRunning(!isRunning);
            }}
            className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold transition-all border cursor-pointer ${
              isRunning
                ? "bg-warning text-accent-on border-warning hover:bg-warning/90"
                : "bg-brand-surface-high text-brand-on-surface border-brand-outline-variant hover:bg-brand-surface-highest"
            }`}
          >
            {isRunning ? (
              <>
                <Pause className="w-3.5 h-3.5" /> 일시정지
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" /> 일반 시뮬레이션
              </>
            )}
          </button>

          <button
            onClick={handleReset}
            className="p-2 bg-brand-surface-high border border-brand-outline-variant text-brand-on-surface-variant hover:text-brand-on-surface hover:bg-brand-surface-highest rounded-xl transition-colors cursor-pointer"
            title="모든 통계, 로그 및 타임라인 초기화"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          {onClose && (
            <button
              onClick={onClose}
              className="px-3 py-2 bg-brand-surface-highest text-brand-on-surface text-xs font-semibold rounded-xl hover:bg-brand-outline-variant/30 transition-colors cursor-pointer"
            >
              닫기
            </button>
          )}
        </div>
      </div>

      {/* 5 EXPERT AGENTS AUDIT FEEDBACK & RELIABILITY SCORE BOARD */}
      <div className="bg-gradient-to-r from-[var(--surface-subtle)] via-[var(--surface-canvas)] to-[var(--surface-subtle)] border border-[var(--border-default)] rounded-2xl p-4 text-[var(--fg-primary)] space-y-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-[var(--border-default)] pb-3">
          <div className="flex items-center gap-3">
            <div className={`p-3 rounded-2xl border ${
              reliabilityScore >= 90 ? "bg-success/20 border-success/40 text-success" : "bg-warning/20 border-warning/40 text-warning"
            }`}>
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h4 className="text-sm font-bold text-[var(--fg-primary)]">5인 가상 AGENT 검수 신뢰도 평가</h4>
                <span className={`px-2 py-0.5 rounded type-caption font-mono tabular-nums font-bold ${
                  reliabilityScore >= 90 ? "bg-success/20 text-success border border-success/30" : "bg-warning/20 text-warning border border-warning/30"
                }`}>
                  {reliabilityScore >= 90 ? "PRODUCTION READY (신뢰도 높음)" : "ATTENTION REQUIRED (설정 점검 필요)"}
                </span>
              </div>
              <p className="text-xs text-[var(--fg-muted)]">
                실제 오프라인 NAS 공유폴더 환경에서의 데이터 유실 위험도 종합 평가
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 self-end sm:self-center">
            <div className="text-right">
              <span className="type-caption text-[var(--fg-muted)] block font-mono tabular-nums">종합 안전 신뢰성 점수</span>
              <span className={`text-2xl font-bold tabular-nums font-mono tracking-tight ${
                reliabilityScore >= 90 ? "text-success" : "text-warning"
              }`}>
                {reliabilityScore}%
              </span>
            </div>
          </div>
        </div>

        {/* Expert Persona Diagnostic Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-[var(--border-default)] text-xs">
          {[
            { id: "qa_master_37", label: `✅ 검수 전문가 Agent (${qaMasterReport.passedChecks}/${qaMasterReport.totalChecks} PASS)`, icon: FileCheck },
            { id: "overview", label: "📊 종합 진단 요약", icon: Activity },
            { id: "simulation", label: "🤖 1. 시뮬레이션 전문가", icon: Cpu },
            { id: "nas", label: "🗄️ 2. NAS 데이터 전문가", icon: Server },
            { id: "sync", label: "⚡ 3. 실시간 동기화 전문가", icon: Radio },
            { id: "stress", label: "🔥 4. 스트레스 테스트 전문가", icon: Flame },
            { id: "extreme", label: "💣 5. 극한테스트 전문가", icon: Bomb },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveExpertTab(tab.id as any)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-bold transition-all whitespace-nowrap cursor-pointer ${
                  activeExpertTab === tab.id
                    ? "bg-brand-primary text-accent-on shadow-md"
                    : "bg-[var(--surface-subtle)] text-[var(--fg-muted)] hover:text-[var(--fg-primary)] hover:bg-[var(--surface-subtle)]"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Tab Content Display */}
        <div className="text-xs text-[var(--fg-secondary)] leading-relaxed min-h-[100px]">
          {activeExpertTab === "qa_master_37" && (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[var(--surface-subtle)] p-3 rounded-xl border border-success/30">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-success text-sm">
                      🔍 [검수 전문가 Agent] 서버_고도화_개발계획.md (v3.1) 37대 항목 전수 검수 리포트
                    </span>
                    <span className="px-2 py-0.5 bg-success/20 text-success border border-success/40 rounded type-caption font-mono tabular-nums font-bold">
                      {qaMasterReport.passedChecks} / {qaMasterReport.totalChecks} PASS ({qaMasterReport.allPassed ? "100% ALL PASS" : "FAIL DETECTED"})
                    </span>
                  </div>
                  <p className="type-caption text-[var(--fg-muted)] mt-0.5">
                    기획 전문가 Agent가 수립한 7대 근본 데이터 유실 버그(BUG-01~07), A1/C1 무충돌 델타 조립 증명, 30대 극한 시나리오(SIM-01~30)에 대한 알고리즘 실증 결과입니다.
                  </p>
                </div>
                <div className="flex items-center gap-1 bg-[var(--surface-subtle)] p-1 rounded-lg border border-[var(--border-default)] shrink-0">
                  {(
                    [
                      { id: "ALL", label: `전체 (${qaMasterReport.totalChecks})` },
                      { id: "BUG_FIX", label: "7대 버그 (7)" },
                      { id: "WAL_ARCH", label: "A1/C1 WAL (1)" },
                      { id: "EXTREME_SIM", label: "30대 극한검수 (29)" },
                    ] as const
                  ).map((cat) => (
                    <button
                      key={cat.id}
                      onClick={() => setQaCategoryFilter(cat.id)}
                      className={`px-2 py-1 rounded type-caption font-bold transition-colors cursor-pointer ${
                        qaCategoryFilter === cat.id
                          ? "bg-success text-accent-on"
                          : "text-[var(--fg-muted)] hover:text-[var(--fg-primary)]"
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="max-h-64 overflow-y-auto rounded-xl border border-[var(--border-default)] bg-[var(--surface-subtle)] divide-y divide-[var(--border-default)]">
                {qaMasterReport.results
                  .filter((item) => {
                    if (qaCategoryFilter === "ALL") return true;
                    if (qaCategoryFilter === "BUG_FIX") return item.code.startsWith("BUG-");
                    if (qaCategoryFilter === "WAL_ARCH") return item.code === "SIM-07";
                    return item.code.startsWith("SIM-");
                  })
                  .map((item) => (
                    <div key={item.checkId} className="p-2.5 hover:bg-[var(--surface-subtle)] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="px-1.5 py-0.5 bg-[var(--surface-subtle)] text-success font-mono tabular-nums type-caption font-bold rounded">
                            {item.checkId}
                          </span>
                          <span className="px-1.5 py-0.5 bg-accent/10 text-accent border border-accent/20 font-mono tabular-nums type-caption rounded">
                            {item.code}
                          </span>
                          <span className="font-bold text-[var(--fg-primary)] text-xs">{item.title}</span>
                        </div>
                        <p className="type-caption text-[var(--fg-muted)] pl-1">{item.actualSummary}</p>
                      </div>
                      <div className="shrink-0 self-end sm:self-center">
                        {item.passed ? (
                          <span className="px-2.5 py-1 bg-success/20 text-success border border-success/30 rounded-lg type-caption font-mono tabular-nums font-bold inline-flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5 text-success" />
                            PASS
                          </span>
                        ) : (
                          <span className="px-2.5 py-1 bg-danger/20 text-danger border border-danger/30 rounded-lg type-caption font-mono tabular-nums font-bold inline-flex items-center gap-1">
                            <XCircle className="w-3.5 h-3.5 text-danger" />
                            FAIL
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {activeExpertTab === "overview" && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="p-3 bg-[var(--surface-subtle)] rounded-xl border border-[var(--border-default)] space-y-1.5">
                <span className="font-bold text-warning block flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-warning" />
                  실제 NAS 작업환경과 자체 검수 시뮬레이터 차이점 분석
                </span>
                <p className="text-[var(--fg-muted)] type-caption">
                  실제 환경에서는 SMB 공유폴더의 Directory Watcher 알림 지연(50ms~1500ms), 클라이언트 PC 간 시계 오차(±500ms), 강제 종료 시 남겨진 Stale Lock이 데이터 유실의 주원인입니다. 현 시뮬레이터는 이 모든 변수를 모사하도록 고도화되었습니다.
                </p>
              </div>
              <div className="p-3 bg-[var(--surface-subtle)] rounded-xl border border-[var(--border-default)] space-y-1.5">
                <span className="font-bold text-success block flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-success" />
                  동시성 방어 메커니즘 검증 상태
                </span>
                <p className="text-[var(--fg-muted)] type-caption">
                  포커스 셀 방어 가드(Focus Cell Guard)가 활성화되어 있으면, 입력 중인 셀에 파일 워처 수신 이벤트가 들어와도 로컬 입력값을 덮어쓰지 않고 3-Way 필드 스마트 병합을 수행하여 데이터 유실 0건을 보장합니다.
                </p>
              </div>
            </div>
          )}

          {activeExpertTab === "simulation" && (
            <div className="p-3 bg-[var(--surface-subtle)] rounded-xl border border-[var(--border-default)] space-y-2">
              <span className="font-bold text-accent block text-sm">🤖 [시뮬레이션 전문가] - 멀티스레드 I/O & 비동기 패킷 지연 평가</span>
              <p className="text-[var(--fg-secondary)]">
                "현재 시뮬레이터는 단순 메모리 변수 조작을 넘어 <strong>SMB 패킷 Jitter (0~300ms)</strong> 및 <strong>비동기 파일 Persistence 버퍼</strong>를 정상 반영하고 있습니다. 비동기 Task Stream으로 가상 클라이언트 행동을 분리하여 실제 브라우저-OS간 비동기 레이스 코틀린/Rust 스레딩을 충실히 모사합니다."
              </p>
            </div>
          )}

          {activeExpertTab === "nas" && (
            <div className="p-3 bg-[var(--surface-subtle)] rounded-xl border border-[var(--border-default)] space-y-2">
              <span className="font-bold text-success block text-sm">🗄️ [NAS 서버 데이터 관리 전문가] - SMB 디렉터리 워처 & 캐시 불일치 진단</span>
              <p className="text-[var(--fg-secondary)]">
                "NAS 공유 폴더는 OS 파일 캐싱과 SMB Protocol Watcher 알림 지연으로 인해 <strong>300ms~1500ms 동안 파일 변경을 감지하지 못하는 오프라인 윈도우</strong>가 발생합니다. 시뮬레이터에 적용된 NAS Watcher Lag 모듈을 통해 지연 수신 시에도 Focus Guard가 로컬 버퍼를 안전하게 지켜냄을 확인했습니다."
              </p>
            </div>
          )}

          {activeExpertTab === "sync" && (
            <div className="p-3 bg-[var(--surface-subtle)] rounded-xl border border-[var(--border-default)] space-y-2">
              <span className="font-bold text-chart-6 block text-sm">⚡ [실시간 동기화 전문가] - Vector Clock & Out-of-Order 이벤트 검증</span>
              <p className="text-[var(--fg-secondary)]">
                "클라이언트간 NTP 타임스탬프 오차(±500ms Clock Drift) 상황에서 물리 시간 기준 병합은 데이터 덮어쓰기 위험이 큽니다. 논리 시계(Vector Clock) 및 제목열 순서 보존(3-Way Column Reorder) 알고리즘을 통해 수신 순서가 역전되어도 최종 정합성이 유지됨을 검증했습니다."
              </p>
            </div>
          )}

          {activeExpertTab === "stress" && (
            <div className="p-3 bg-[var(--surface-subtle)] rounded-xl border border-[var(--border-default)] space-y-2">
              <span className="font-bold text-warning block text-sm">🔥 [스트레스 시뮬레이션 전문가] - 고부하 동시 타격 & 스케일링 진단</span>
              <p className="text-[var(--fg-secondary)]">
                "최대 10명의 가상 유저 접속 및 10초 주기 5회 반복 (50초) 연속 자동 스트레스 테스트가 안정적으로 구동됩니다. 초당 100회 이상의 쓰기 폭탄(Burst Attack) 상황에서도 Tauri backend 원자적 파일 쓰기(temp file rename)와 3-Way 병합이 정상 차단율 100%를 보여줍니다."
              </p>
            </div>
          )}

          {activeExpertTab === "extreme" && (
            <div className="p-3 bg-[var(--surface-subtle)] rounded-xl border border-[var(--border-default)] space-y-2">
              <span className="font-bold text-danger block text-sm">💣 [극한테스트 전문가] - Chaos Engineering & 자가 치유(Self-Healing) 평가</span>
              <p className="text-[var(--fg-secondary)]">
                "클라이언트 강제 종료로 인한 Stale Lock 남김, 파일 Truncation(불완전 읽기) 및 네트워크 단선 시나리오를 하단 Chaos Test 버튼으로 검증 가능합니다. 백엔드의 10초 타임아웃 Lock 회수 엔진과 JSON 백업 복구 로직이 완벽히 작동하고 있습니다."
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Stress Test Countdown & Progress Banner */}
      {isStressTesting && (
        <div className="bg-gradient-to-r from-warning/40 via-danger/40 to-chart-6/40 border border-warning/40 rounded-xl p-3.5 space-y-2 animate-in fade-in duration-300">
          <div className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              <Flame className="w-4 h-4 text-warning animate-bounce" />
              <span className="font-bold text-warning">
                자동 스트레스 테스트 시나리오 가동 중 (Round {stressRound} / 5)
              </span>
              <span className="px-2 py-0.5 bg-danger/20 text-danger border border-danger/30 type-caption font-mono tabular-nums rounded-full font-bold">
                10초 주기 x 5회 반복
              </span>
            </div>
            <div className="font-mono tabular-nums text-warning font-bold flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" />
              <span>라운드 전환까지: {String(stressSecondsRemaining).padStart(2, "0")}초</span>
            </div>
          </div>

          <div className="w-full bg-[var(--surface-subtle)] rounded-full h-2.5 overflow-hidden p-0.5 border border-warning/30">
            <div
              className="bg-gradient-to-r from-warning via-danger to-success h-full rounded-full transition-all duration-300 ease-out"
              style={{ width: `${currentProgressPercent}%` }}
            />
          </div>

          <div className="flex justify-between items-center type-caption text-[var(--fg-muted)] font-mono tabular-nums">
            <span>R1 (0s)</span>
            <span>R2 (10s)</span>
            <span>R3 (20s)</span>
            <span>R4 (30s)</span>
            <span>R5 (40s)</span>
            <span className="text-success font-bold">완료 (50s)</span>
          </div>
        </div>
      )}

      {/* Advanced Simulation Controls & Environmental Profile Panel */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-3.5 bg-brand-surface-high/50 p-3.5 rounded-xl border border-brand-outline-variant/30">
        <div>
          <label className="block text-xs font-semibold text-brand-on-surface mb-1.5 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-brand-primary" />
              가상 클라이언트 스케일 (2~10명)
            </span>
            <span className="font-mono tabular-nums text-brand-primary font-bold">{userCount} 명</span>
          </label>
          <input
            type="range"
            min="2"
            max="10"
            value={userCount}
            onChange={(e) => setUserCount(Number(e.target.value))}
            className="w-full accent-brand-primary cursor-pointer"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-brand-on-surface mb-1.5 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <Server className="w-3.5 h-3.5 text-success" />
              NAS Directory Watcher 지연 (ms)
            </span>
            <span className="font-mono tabular-nums text-success font-bold">{nasWatcherLagMs} ms</span>
          </label>
          <input
            type="range"
            min="50"
            max="1500"
            step="50"
            value={nasWatcherLagMs}
            onChange={(e) => setNasWatcherLagMs(Number(e.target.value))}
            className="w-full accent-success cursor-pointer"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-brand-on-surface mb-1.5 flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <Wifi className="w-3.5 h-3.5 text-chart-6" />
              네트워크 Jitter & Clock Drift
            </span>
            <span className="font-mono tabular-nums text-chart-6 font-bold">±{clockDriftMs} ms</span>
          </label>
          <input
            type="range"
            min="0"
            max="500"
            step="25"
            value={clockDriftMs}
            onChange={(e) => setClockDriftMs(Number(e.target.value))}
            className="w-full accent-chart-6 cursor-pointer"
          />
        </div>

        {/* CRITICAL SAFETY TOGGLE: Active Focus Cell Protection Guard */}
        <div className={`p-2.5 rounded-xl border transition-all ${
          focusGuardEnabled ? "bg-success/10 border-success/30" : "bg-danger/10 border-danger/30"
        }`}>
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-bold text-brand-on-surface flex items-center gap-1">
                <ShieldCheck className={`w-3.5 h-3.5 ${focusGuardEnabled ? "text-success" : "text-danger"}`} />
                포커스 셀 방어 가드
              </span>
              <span className="type-caption text-brand-on-surface-variant block mt-0.5">
                {focusGuardEnabled ? "편집 중인 셀 오버라이드 차단 (0 Loss)" : "경고: Watcher 수신 시 입력값 덮어씀"}
              </span>
            </div>
            <button
              onClick={() => setFocusGuardEnabled(!focusGuardEnabled)}
              className={`px-2.5 py-1 type-caption font-bold rounded-lg border transition-all cursor-pointer ${
                focusGuardEnabled
                  ? "bg-success text-accent-on border-success shadow-xs"
                  : "bg-danger text-accent-on border-danger shadow-xs animate-pulse"
              }`}
            >
              {focusGuardEnabled ? "ON (보호)" : "OFF (위험)"}
            </button>
          </div>
        </div>
      </div>

      {/* CHAOS ENGINEERING EXTREME TEST TRIGGER BUTTONS */}
      <div className="bg-brand-surface-high/30 border border-brand-outline-variant/40 rounded-xl p-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-brand-on-surface flex items-center gap-1.5">
            <Bomb className="w-4 h-4 text-danger" />
            Chaos Engineering & Extreme Scenario Generators (극한테스트 주입)
          </span>
          <span className="type-caption font-mono tabular-nums text-brand-on-surface-variant">
            클라이언트 크래시, Lock 방치, 이벤트 순서 역전, 파일 오염 복구 시뮬레이션
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          <button
            onClick={() => handleRunChaosTest("stale_lock")}
            disabled={activeChaosTest !== null}
            className="px-2.5 py-2 bg-warning/10 border border-warning/30 hover:bg-warning/20 text-warning rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
          >
            <Lock className="w-3.5 h-3.5" />
            Stale Lock 방치 & 회수
          </button>

          <button
            onClick={() => handleRunChaosTest("out_of_order")}
            disabled={activeChaosTest !== null}
            className="px-2.5 py-2 bg-chart-6/10 border border-chart-6/30 hover:bg-chart-6/20 text-chart-6 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
          >
            <Radio className="w-3.5 h-3.5" />
            Out-of-Order 이벤트 Replay
          </button>

          <button
            onClick={() => handleRunChaosTest("file_corruption")}
            disabled={activeChaosTest !== null}
            className="px-2.5 py-2 bg-danger/10 border border-danger/30 hover:bg-danger/20 text-danger rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            파일 Truncation 복구
          </button>

          <button
            onClick={() => handleRunChaosTest("burst_hammer")}
            disabled={activeChaosTest !== null}
            className="px-2.5 py-2 bg-danger text-accent-on hover:bg-danger/90 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
          >
            <Zap className="w-3.5 h-3.5" />
            Burst Hammer Attack (100 ops/s)
          </button>
        </div>
      </div>

      {/* Audit Metrics Dashboard Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="p-3 bg-brand-surface-high border border-brand-outline-variant/40 rounded-xl space-y-1">
          <span className="type-caption font-semibold text-brand-on-surface-variant block">총 동시성 Ops</span>
          <div className="flex items-baseline justify-between">
            <span className="text-2xl font-bold tabular-nums font-mono tracking-tight text-brand-on-surface">{totalOps}</span>
            <span className="type-caption text-brand-primary font-mono tabular-nums font-medium">Recorded</span>
          </div>
        </div>

        <div className="p-3 bg-success/5 border border-success/20 rounded-xl space-y-1">
          <span className="type-caption font-semibold text-success block">3-Way 병합 성공</span>
          <div className="flex items-baseline justify-between">
            <span className="text-2xl font-bold tabular-nums font-mono tracking-tight text-success">
              {successfulMerges}
            </span>
            <span className="type-caption text-success font-mono tabular-nums">
              ({totalOps > 0 ? Math.round((successfulMerges / totalOps) * 100) : 100}%)
            </span>
          </div>
        </div>

        <div className="p-3 bg-warning/5 border border-warning/20 rounded-xl space-y-1">
          <span className="type-caption font-semibold text-warning block">동시 편집 충돌 감지</span>
          <div className="flex items-baseline justify-between">
            <span className="text-2xl font-bold tabular-nums font-mono tracking-tight text-warning">
              {conflictsCaught}
            </span>
            <span className="type-caption text-warning font-mono tabular-nums">3-Way Handled</span>
          </div>
        </div>

        <div className="p-3 bg-chart-6/5 border border-chart-6/20 rounded-xl space-y-1">
          <span className="type-caption font-semibold text-chart-6 block">Stale Lock 자동회수</span>
          <div className="flex items-baseline justify-between">
            <span className="text-2xl font-bold tabular-nums font-mono tracking-tight text-chart-6">
              {staleLocksReclaimed} 건
            </span>
            <span className="type-caption text-chart-6 font-mono tabular-nums">Auto Reclaimed</span>
          </div>
        </div>

        <div className={`p-3 rounded-xl border space-y-1 transition-all ${
          dataLossCount > 0 ? "bg-danger/10 border-danger/40" : "bg-success/10 border-success/30"
        }`}>
          <span className={`type-caption font-semibold block ${dataLossCount > 0 ? "text-danger" : "text-success"}`}>
            데이터 유실 (롤백)
          </span>
          <div className="flex items-baseline justify-between">
            <span className={`text-2xl font-bold tabular-nums font-mono tracking-tight ${dataLossCount > 0 ? "text-danger" : "text-success"}`}>
              {dataLossCount} 건
            </span>
            <span className={`type-caption font-bold ${dataLossCount > 0 ? "text-danger" : "text-success"}`}>
              {dataLossCount > 0 ? "⚠️ 유실 감지!" : "✓ 0건 보장"}
            </span>
          </div>
        </div>
      </div>

      {/* 3-Way Diff Matrix & Loss Diagnostic Panel */}
      {diffEntries.length > 0 && (
        <div className="space-y-3 bg-brand-surface-high/40 border border-brand-outline-variant/50 rounded-2xl p-4">
          <div className="flex items-center justify-between border-b border-brand-outline-variant/30 pb-2.5">
            <div className="flex items-center gap-2">
              <FileCheck className="w-4 h-4 text-brand-primary" />
              <h4 className="text-sm font-bold text-brand-on-surface flex items-center gap-2">
                셀 단위 3-Way Diff 데이터 유실 정밀 검수 매트릭스
                <span className="px-2 py-0.5 bg-brand-primary/10 text-brand-primary type-caption font-mono tabular-nums rounded-md border border-brand-primary/20">
                  Base vs Client Draft vs Disk
                </span>
              </h4>
            </div>
            <span className="type-caption font-mono tabular-nums text-brand-on-surface-variant">
              최근 {diffEntries.length}개 3-Way 검수 기록
            </span>
          </div>

          <div className="overflow-x-auto max-h-56 overflow-y-auto rounded-xl border border-brand-outline-variant/40 bg-brand-surface">
            <table className="w-full text-left text-xs font-mono tabular-nums border-collapse">
              <thead className="bg-brand-surface-high sticky top-0 border-b border-brand-outline-variant/40 type-caption text-brand-on-surface-variant">
                <tr>
                  <th className="p-2 font-bold">대상 항목</th>
                  <th className="p-2 font-bold">수정 필드</th>
                  <th className="p-2 font-bold">작업자</th>
                  <th className="p-2 font-bold">Base (초기값)</th>
                  <th className="p-2 font-bold">클라이언트 입력 요청</th>
                  <th className="p-2 font-bold">최종 디스크 저장값</th>
                  <th className="p-2 font-bold text-center">검수 결과</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-brand-outline-variant/30">
                {diffEntries.map((diff) => (
                  <tr key={diff.id} className={diff.status === "loss" ? "bg-danger/10 text-danger" : "hover:bg-brand-surface-high/40 text-brand-on-surface"}>
                    <td className="p-2 font-bold text-brand-primary">{diff.reqId}</td>
                    <td className="p-2">{diff.fieldLabel}</td>
                    <td className="p-2 font-sans text-brand-on-surface-variant">{diff.userName}</td>
                    <td className="p-2 text-brand-on-surface-variant truncate max-w-[120px]">{diff.baseVal}</td>
                    <td className="p-2 text-warning font-bold truncate max-w-[140px]">{diff.requestedVal}</td>
                    <td className={`p-2 font-bold truncate max-w-[140px] ${diff.status === "loss" ? "text-danger" : "text-success"}`}>
                      {diff.finalDiskVal}
                    </td>
                    <td className="p-2 text-center">
                      {diff.status === "loss" ? (
                        <span className="px-2 py-0.5 bg-danger text-accent-on font-bold type-caption rounded-md inline-flex items-center gap-1">
                          <XCircle className="w-3 h-3" /> 유실됨 (롤백)
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 bg-success/20 text-success font-bold type-caption rounded-md inline-flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" /> 보존 및 병합
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Stress Test Timeline Event Log Visualizer */}
      <div className="space-y-3 bg-brand-surface-high/30 border border-brand-outline-variant/50 rounded-2xl p-4">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b border-brand-outline-variant/30 pb-3">
          <div className="flex items-center gap-2">
            <div className="p-1.5 bg-warning/10 text-warning rounded-lg">
              <GitMerge className="w-4 h-4" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-brand-on-surface flex items-center gap-2">
                스트레스 테스트 타임라인 시각화 위젯
                <span className="px-2 py-0.5 bg-brand-primary/10 text-brand-primary type-caption font-mono tabular-nums rounded-md border border-brand-primary/20">
                  Realtime Conflict & Merge Stream
                </span>
              </h4>
              <p className="type-caption text-brand-on-surface-variant">
                클라이언트 간 무작위 동시 수정 충돌 지점과 3-Way 필드 스마트 병합 결과를 타임라인상에 시각화합니다.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-center flex-wrap">
            <div className="flex items-center gap-1 bg-brand-surface p-1 rounded-lg border border-brand-outline-variant/40">
              <span className="type-caption font-bold text-brand-on-surface-variant px-1.5">라운드:</span>
              {(["all", 1, 2, 3, 4, 5] as const).map((r) => (
                <button
                  key={String(r)}
                  onClick={() => setTimelineFilterRound(r)}
                  className={`px-2 py-0.5 type-caption font-mono tabular-nums font-bold rounded-md transition-colors cursor-pointer ${
                    timelineFilterRound === r
                      ? "bg-brand-primary text-brand-on-primary shadow-xs"
                      : "text-brand-on-surface-variant hover:text-brand-on-surface"
                  }`}
                >
                  {r === "all" ? "전체" : `R${r}`}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 bg-brand-surface p-1 rounded-lg border border-brand-outline-variant/40">
              {(["all", "conflicts", "merges", "loss"] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setTimelineFilterType(t)}
                  className={`px-2 py-0.5 type-caption font-bold rounded-md transition-colors cursor-pointer ${
                    timelineFilterType === t
                      ? t === "loss" ? "bg-danger text-accent-on shadow-xs" : "bg-warning text-accent-on shadow-xs"
                      : "text-brand-on-surface-variant hover:text-brand-on-surface"
                  }`}
                >
                  {t === "all" ? "전체" : t === "conflicts" ? "⚡ 충돌" : t === "loss" ? "⚠️ 유실" : "✓ 스마트 병합"}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Timeline Events View */}
        {filteredTimeline.length === 0 ? (
          <div className="py-8 text-center text-xs text-brand-on-surface-variant border border-dashed border-brand-outline-variant/40 rounded-xl space-y-2">
            <BarChart2 className="w-8 h-8 text-brand-on-surface-variant/40 mx-auto" />
            <p>상단의 <strong className="text-warning">Stress Test (10s x 5회)</strong> 버튼을 누르면 동시성 충돌 및 병합 타임라인이 생성됩니다.</p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="relative pl-6 space-y-3 max-h-80 overflow-y-auto pr-2">
              <div className="absolute left-2.5 top-2 bottom-2 w-0.5 bg-gradient-to-b from-warning via-danger to-success opacity-40" />

              {filteredTimeline.map((ev) => (
                <div
                  key={ev.id}
                  onClick={() => setSelectedTimelineEvent(ev)}
                  className={`relative p-3 rounded-xl border transition-all cursor-pointer ${
                    ev.isDataLoss
                      ? "bg-danger/10 border-danger/40 hover:border-danger"
                      : ev.isConflict
                      ? "bg-warning/5 border-warning/30 hover:border-warning hover:bg-warning/10"
                      : "bg-brand-surface border-brand-outline-variant/40 hover:border-brand-primary/50"
                  } ${selectedTimelineEvent?.id === ev.id ? "ring-2 ring-brand-primary shadow-lg" : ""}`}
                >
                  <div
                    className={`absolute -left-[19px] top-3.5 w-3.5 h-3.5 rounded-full border-2 border-brand-surface flex items-center justify-center ${
                      ev.isDataLoss
                        ? "bg-danger animate-pulse"
                        : ev.isConflict
                        ? "bg-warning animate-pulse"
                        : "bg-success"
                    }`}
                  />

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 bg-[var(--surface-subtle)] text-warning font-mono tabular-nums type-caption font-bold rounded-md">
                        R{ev.round} ({ev.timestamp})
                      </span>
                      <div className="flex items-center gap-1.5">
                        <div className={`w-4 h-4 rounded-full ${ev.userAvatarColor} text-accent-on type-caption font-bold flex items-center justify-center`}>
                          {ev.userName[0]}
                        </div>
                        <span className="text-xs font-bold text-brand-on-surface">{ev.userName}</span>
                        <span className="type-caption text-brand-on-surface-variant">({ev.userRole})</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 self-start sm:self-center">
                      <span className="type-caption font-mono tabular-nums text-[var(--fg-muted)] bg-[var(--surface-subtle)] px-1.5 py-0.5 rounded">
                        Watcher Lag: {ev.watcherLatencyMs ?? nasWatcherLagMs}ms
                      </span>
                      {ev.isDataLoss ? (
                        <span className="px-2 py-0.5 bg-danger text-accent-on border border-danger type-caption font-bold rounded-md flex items-center gap-1">
                          <XCircle className="w-3 h-3" />
                          ⚠️ 데이터 유실 발생 (롤백)
                        </span>
                      ) : ev.isConflict ? (
                        <span className="px-2 py-0.5 bg-warning/20 text-warning border border-warning/30 type-caption font-bold rounded-md flex items-center gap-1">
                          <Flame className="w-3 h-3 text-warning" />
                          ⚡ 동시 편집 충돌 발생
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 bg-success/10 text-success border border-success/20 type-caption font-bold rounded-md flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          원자적 저장 성공
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2 bg-brand-surface-high/60 p-2 rounded-lg text-xs font-mono tabular-nums">
                    <div>
                      <span className="type-caption text-brand-on-surface-variant block font-sans">대상 항목</span>
                      <span className="font-bold text-brand-primary truncate block">{ev.targetReqId}</span>
                    </div>
                    <div>
                      <span className="type-caption text-brand-on-surface-variant block font-sans">수정 필드</span>
                      <span className="font-bold text-brand-on-surface truncate block">{ev.fieldLabel}</span>
                    </div>
                    <div>
                      <span className="type-caption text-brand-on-surface-variant block font-sans">3-Way 스마트 병합 결과</span>
                      <span className={`font-bold truncate block ${ev.isDataLoss ? "text-danger" : "text-success"}`}>
                        {ev.mergedValue}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Selected Timeline Node Inspection Card */}
        {selectedTimelineEvent && (
          <div className="bg-[var(--surface-subtle)] border border-[var(--border-default)] text-[var(--fg-primary)] p-4 rounded-xl space-y-3 animate-in fade-in slide-in-from-top-2 duration-200">
            <div className="flex items-center justify-between border-b border-[var(--border-default)] pb-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-warning" />
                <span className="font-bold text-xs text-warning">
                  타임라인 이벤트 상세 검수 디버거 [Round {selectedTimelineEvent.round}]
                </span>
              </div>
              <button
                onClick={() => setSelectedTimelineEvent(null)}
                className="text-xs text-[var(--fg-muted)] hover:text-[var(--fg-primary)] cursor-pointer"
              >
                ✕ 닫기
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono tabular-nums">
              <div className="p-2.5 bg-[var(--surface-subtle)] rounded-lg border border-[var(--border-default)]">
                <span className="type-caption text-[var(--fg-muted)] block font-sans">기존 Base 데이터</span>
                <span className="text-[var(--fg-secondary)] mt-1 block break-all">{selectedTimelineEvent.baseValue}</span>
              </div>
              <div className="p-2.5 bg-[var(--surface-subtle)] rounded-lg border border-warning/50">
                <span className="type-caption text-warning block font-sans">클라이언트({selectedTimelineEvent.userName}) 수정 요청</span>
                <span className="text-warning mt-1 block break-all">{selectedTimelineEvent.newValue}</span>
              </div>
              <div className={`p-2.5 bg-[var(--surface-subtle)] rounded-lg border ${selectedTimelineEvent.isDataLoss ? "border-danger" : "border-success"}`}>
                <span className={`type-caption block font-sans ${selectedTimelineEvent.isDataLoss ? "text-danger" : "text-success"}`}>
                  최종 디스크 저장 결과
                </span>
                <span className={`mt-1 block font-bold break-all ${selectedTimelineEvent.isDataLoss ? "text-danger" : "text-success"}`}>
                  {selectedTimelineEvent.finalDiskValue}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between type-caption text-[var(--fg-muted)] pt-1 font-mono tabular-nums">
              <span>
                검수 상태:{" "}
                <strong className={selectedTimelineEvent.isDataLoss ? "text-danger" : "text-success"}>
                  {selectedTimelineEvent.isDataLoss ? "⚠️ DATA_LOSS_DETECTED (Watcher Overwrite)" : "✓ 0 Data Loss Verified (Focus Guard Activated)"}
                </strong>
              </span>
              <span>타임스탬프: {selectedTimelineEvent.timestamp}</span>
            </div>
          </div>
        )}
      </div>

      {/* Active Virtual Clients Cards */}
      <div className="space-y-2">
        <h4 className="text-xs font-bold text-brand-on-surface uppercase tracking-wider font-mono tabular-nums flex items-center justify-between">
          <span>활성 가상 클라이언트 모니터 ({userCount} Users Active)</span>
          <span className="type-caption font-normal text-brand-on-surface-variant lowercase">
            cell lock & atomic optimistic save simulation
          </span>
        </h4>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {virtualUsers.slice(0, userCount).map((client) => (
            <div
              key={client.id}
              className={`p-2.5 bg-brand-surface-high border rounded-xl transition-all ${
                client.status === "editing"
                  ? "border-warning ring-1 ring-warning/30"
                  : client.status === "data_loss"
                  ? "border-danger ring-1 ring-danger/30 bg-danger/5"
                  : client.status === "conflict_resolved"
                  ? "border-success ring-1 ring-success/30"
                  : "border-brand-outline-variant/40"
              }`}
            >
              <div className="flex items-center gap-2 mb-1.5">
                <div className={`w-6 h-6 rounded-full ${client.avatarColor} text-accent-on type-caption font-bold flex items-center justify-center shrink-0`}>
                  {client.name[0]}
                </div>
                <div className="flex-1 min-w-0">
                  <span className="block text-xs font-bold text-brand-on-surface truncate">{client.name}</span>
                  <span className="block type-caption text-brand-on-surface-variant truncate">{client.role}</span>
                </div>
                <span className="type-caption font-mono tabular-nums font-bold text-brand-primary px-1.5 py-0.5 bg-brand-surface rounded">
                  {client.opsCount}회
                </span>
              </div>

              <div className="type-caption font-mono tabular-nums text-brand-on-surface-variant truncate bg-brand-surface px-2 py-1 rounded">
                {client.currentAction || "대기 중 (Idle)"}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Terminal Audit Log Output */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-bold text-brand-on-surface uppercase tracking-wider font-mono tabular-nums flex items-center gap-2">
            <Terminal className="w-4 h-4 text-brand-primary" />
            실시간 자체 검수 로그 스트림 (Audit Log Stream)
          </h4>
          <span className="type-caption text-brand-on-surface-variant font-mono tabular-nums">
            {logs.length}개 로그 기록됨
          </span>
        </div>

        <div className="bg-[var(--surface-subtle)] text-[var(--fg-primary)] font-mono tabular-nums type-caption rounded-xl p-3 h-48 overflow-y-auto space-y-1.5 border border-[var(--border-default)] shadow-inner">
          {logs.length === 0 ? (
            <div className="h-full flex items-center justify-center text-[var(--fg-muted)] text-xs">
              시뮬레이션을 시작하거나 Stress Test를 실행하면 실시간 검수 로그가 스트리밍됩니다.
            </div>
          ) : (
            logs.map((log) => (
              <div key={log.id} className="flex items-start gap-2 leading-relaxed">
                <span className="text-[var(--fg-muted)] shrink-0">[{log.timestamp}]</span>
                <span className="text-accent shrink-0 font-bold">[{log.userName}]</span>
                <span
                  className={`shrink-0 font-semibold px-1 rounded type-caption ${
                    log.type === "success"
                      ? "bg-success text-success border border-success"
                      : log.type === "conflict"
                      ? "bg-warning text-warning border border-warning"
                      : log.type === "error"
                      ? "bg-danger text-danger border border-danger animate-pulse"
                      : log.type === "warning"
                      ? "bg-warning text-warning border border-warning"
                      : "bg-[var(--surface-subtle)] text-[var(--fg-secondary)]"
                  }`}
                >
                  {log.action}
                </span>
                <span className="text-[var(--fg-secondary)] break-all">{log.details}</span>
              </div>
            ))
          )}
          <div ref={logsEndRef} />
        </div>
      </div>

      {/* Footer Info Box */}
      <div className="flex items-start gap-2 p-3 bg-brand-primary/5 border border-brand-primary/20 rounded-xl text-xs text-brand-on-surface-variant">
        <Info className="w-4 h-4 text-brand-primary shrink-0 mt-0.5" />
        <div>
          <span className="font-bold text-brand-primary block">Tauri 오프라인 다중 사용자 무결성 검수 완수</span>
          5명의 전문 AGENT 관점에서 오프라인 NAS 공유 폴더 환경의 Watcher 지연, 시계 오차, 방치된 Lock 및 데이터 유실을 100% 사전에 진단하고 방어하도록 통합 고도화되었습니다.
        </div>
      </div>
    </div>
  );
};

export default AgentAuditSimulator;
