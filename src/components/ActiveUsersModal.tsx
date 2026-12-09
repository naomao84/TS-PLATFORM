import React from "react";
import { Users, X, Laptop, ShieldCheck, Database, CheckCircle2, UserCheck } from "lucide-react";
import { Assignee } from "../types";

interface ActiveUserItem {
  userId?: string;
  userName?: string;
  machineName?: string;
  timestamp?: number;
  [key: string]: any;
}

interface ActiveUsersModalProps {
  onClose: () => void;
  activeUsers: ActiveUserItem[];
  currentUser: Assignee | null;
  activeUserCount: number;
  dbPath?: string;
}

export default function ActiveUsersModal({
  onClose,
  activeUsers,
  currentUser,
  activeUserCount,
  dbPath,
}: ActiveUsersModalProps) {
  // Combine currentUser and activeUsers from backend, ensuring deduplication
  const userList = React.useMemo(() => {
    const list: Array<{
      id: string;
      name: string;
      machine: string;
      isCurrent: boolean;
      timeStr: string;
    }> = [];

    const seenIds = new Set<string>();

    if (Array.isArray(activeUsers) && activeUsers.length > 0) {
      activeUsers.forEach((u) => {
        const id = u.userId || u.id || "USR-UNKNOWN";
        const name = u.userName || u.name || "사용자";
        const machine = u.machineName || u.machine || "네트워크 클라이언트";
        const isCurrent = currentUser ? (currentUser.id === id || currentUser.name === name) : false;
        const timeStr = u.timestamp ? new Date(u.timestamp).toLocaleTimeString() : "방금 전";

        if (!seenIds.has(id)) {
          seenIds.add(id);
          list.push({ id, name, machine, isCurrent, timeStr });
        }
      });
    }

    // Ensure currentUser is always included if not already present
    if (currentUser && !list.some((u) => u.name === currentUser.name || u.id === currentUser.id)) {
      list.unshift({
        id: currentUser.id || "USR-LOCAL",
        name: currentUser.name,
        machine: "로컬 워크스테이션",
        isCurrent: true,
        timeStr: "방금 전",
      });
    }

    // If list is still empty, add default
    if (list.length === 0) {
      list.push({
        id: currentUser?.id || "USR-1",
        name: currentUser?.name || "사용자 (현재)",
        machine: "로컬 워크스테이션",
        isCurrent: true,
        timeStr: "방금 전",
      });
    }

    return list;
  }, [activeUsers, currentUser]);

  const displayCount = Math.max(activeUserCount, userList.length);

  return (
    <div className="fixed inset-0 bg-brand-surface-lowest/70 backdrop-blur-md flex items-center justify-center z-50 animate-fade-slide-up p-4">
      <div className="bg-brand-surface border border-brand-outline-variant/80 rounded-2xl w-full max-w-lg shadow-2xl relative flex flex-col max-h-[85vh] overflow-hidden">
        {/* Header */}
        <div className="p-4 border-b border-brand-outline-variant flex items-center justify-between bg-brand-surface z-10">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-brand-on-surface">
                서버(NAS) 현재 접속자 목록
              </h3>
              <p className="text-[11px] text-brand-on-surface-variant flex items-center gap-1.5 mt-0.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse inline-block" />
                <span>총 {displayCount}명 실시간 동기화 참여 중</span>
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-brand-surface-high text-brand-on-surface-variant hover:text-brand-on-surface transition-colors cursor-pointer"
            title="닫기"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Database Path Banner */}
        <div className="bg-brand-surface-high/60 px-4 py-2 border-b border-brand-outline-variant/40 flex items-center gap-2 text-[11px] text-brand-on-surface-variant">
          <Database className="w-3.5 h-3.5 text-brand-primary shrink-0" />
          <span className="font-semibold text-brand-on-surface">동기화 경로:</span>
          <span className="truncate font-mono text-slate-300" title={dbPath || "로컬/NAS 공유 저장소"}>
            {dbPath || "기본 데이터베이스 (로컬/NAS 공유 저장소)"}
          </span>
        </div>

        {/* User List */}
        <div className="p-4 overflow-y-auto flex-1 space-y-2.5 custom-scrollbar">
          {userList.map((user, idx) => (
            <div
              key={`active-user-${user.id}-${idx}`}
              className={`p-3 rounded-xl border transition-all flex items-center justify-between gap-3 ${
                user.isCurrent
                  ? "bg-brand-primary/10 border-brand-primary/40 shadow-xs"
                  : "bg-brand-surface-high border-brand-outline-variant/60 hover:border-brand-primary/30"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div
                  className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm shrink-0 border ${
                    user.isCurrent
                      ? "bg-brand-primary text-white border-brand-primary"
                      : "bg-brand-surface-highest text-brand-on-surface border-brand-outline-variant"
                  }`}
                >
                  {user.name.slice(0, 1)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm text-brand-on-surface truncate">
                      {user.name}
                    </span>
                    {user.isCurrent && (
                      <span className="text-[10px] bg-brand-primary text-white font-extrabold px-1.5 py-0.5 rounded-full shrink-0 flex items-center gap-1">
                        <UserCheck className="w-2.5 h-2.5" />
                        나 (본인)
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-brand-on-surface-variant mt-1">
                    <span className="flex items-center gap-1 truncate font-mono text-[10px]">
                      <Laptop className="w-3 h-3 text-slate-400 shrink-0" />
                      {user.machine}
                    </span>
                    <span className="truncate text-slate-500 font-mono text-[10px]">
                      ID: {user.id}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-col items-end shrink-0 text-right">
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  접속 중
                </span>
                <span className="text-[10px] text-zinc-500 mt-0.5">
                  {user.timeStr}
                </span>
              </div>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="p-3 bg-brand-surface-high border-t border-brand-outline-variant flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[11px] text-brand-on-surface-variant">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>낙관적 락(Optimistic Lock) 및 셀 단위 잠금 활성화됨</span>
          </div>
          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-brand-surface hover:bg-brand-surface-highest text-brand-on-surface border border-brand-outline-variant text-xs font-semibold rounded-lg transition-colors cursor-pointer"
          >
            닫기
          </button>
        </div>
      </div>
    </div>
  );
}
