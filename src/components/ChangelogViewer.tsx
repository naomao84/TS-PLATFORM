import React, { useState, useEffect } from "react";
import { History, X, User } from "lucide-react";

interface ChangelogEntry {
  userId: string;
  userName: string;
  action: string;
  machineName?: string;
  timestamp: number;
}

interface ChangelogViewerProps {
  onClose: () => void;
  dbPath: string;
}

export default function ChangelogViewer({
  onClose,
  dbPath,
}: ChangelogViewerProps) {
  const [logs, setLogs] = useState<ChangelogEntry[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const fetchLogs = async () => {
      // @ts-ignore
      const isTauri = ("__TAURI_INTERNALS__" in window) || ("__TAURI_IPC__" in window);
      if (!isTauri || !dbPath) return;

      setLoading(true);
      try {
        // @ts-ignore
        const { invoke } = await import("@tauri-apps/api/core");
        const now = new Date();
        const dateStr = [
          now.getFullYear(),
          String(now.getMonth() + 1).padStart(2, "0"),
          String(now.getDate()).padStart(2, "0"),
        ].join("-");

        const dailyLogs: ChangelogEntry[] = await invoke("read_changelog", {
          projectPath: dbPath,
          dateStr,
        });
        setLogs(dailyLogs.reverse()); // Show newest first
      } catch (err) {
        console.error("Failed to read changelog", err);
      } finally {
        setLoading(false);
      }
    };
    fetchLogs();
  }, [dbPath]);

  return (
    <div
      data-ui-v2="changelog-viewer"
      className="fixed inset-0 bg-[rgba(15,23,42,0.55)] backdrop-blur-xs z-[9000] flex items-center justify-center p-4"
    >
      <div className="bg-[var(--surface-default)] border border-[var(--border-default)] rounded-xl shadow-2xl max-w-2xl w-full h-[80vh] flex flex-col animate-fade-slide-up">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[var(--border-default)] bg-[var(--surface-subtle)] rounded-t-xl">
          <div className="flex items-center gap-2 text-[var(--fg-primary)]">
            <History className="w-5 h-5 text-[var(--accent)]" />
            <h2 className="type-section-title">
              작업 이력 (실시간 포렌식)
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-[var(--surface-default)] rounded-lg transition-colors text-[var(--fg-muted)] hover:text-[var(--fg-primary)] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 bg-[var(--surface-default)] space-y-3">
          {loading ? (
            <p className="text-center type-body text-[var(--fg-muted)] p-4">
              분석 중...
            </p>
          ) : logs.length === 0 ? (
            <p className="text-center type-body text-[var(--fg-muted)] p-4">
              오늘 기록된 변경 내역이 없습니다.
            </p>
          ) : (
            logs.map((log, i) => (
              <div
                key={i}
                className="flex gap-4 p-3 bg-[var(--surface-subtle)] border border-[var(--border-default)] rounded-lg"
              >
                <div className="w-8 h-8 rounded-full bg-[var(--accent-soft)] flex items-center justify-center text-[var(--accent)] shrink-0">
                  <User className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between mb-1">
                    <span className="font-semibold type-grid-cell text-[var(--fg-primary)] truncate">
                      {log.userName} {log.machineName ? `(${log.machineName})` : ""}
                    </span>
                    <span className="type-caption text-[var(--fg-muted)] font-mono tabular-nums">
                      {new Date(log.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <p className="type-grid-cell text-[var(--fg-secondary)] break-words whitespace-pre-wrap">
                    {log.action}
                  </p>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
