import React, { useEffect, useState } from "react";
import { Lock, Unlock, X, ShieldAlert, RefreshCw } from "lucide-react";

interface LockManagerModalProps {
  onClose: () => void;
  activeLocks: Record<string, any>;
  onForceUnlock: (itemId: string, userId: string) => void;
}

export default function LockManagerModal({
  onClose,
  activeLocks,
  onForceUnlock,
}: LockManagerModalProps) {
  const [now, setNow] = useState(Math.floor(Date.now() / 1000));

  useEffect(() => {
    const interval = setInterval(() => {
      setNow(Math.floor(Date.now() / 1000));
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const locks = Object.entries(activeLocks).map(([itemId, lock]) => ({
    itemId,
    ...lock,
  }));

  return (
    <div className="fixed inset-0 bg-brand-surface-lowest/70 backdrop-blur-md flex items-center justify-center z-50 animate-fade-slide-up">
      <div className="bg-brand-surface border border-brand-outline-variant/80 rounded-2xl w-full max-w-2xl shadow-2xl relative flex flex-col max-h-[80vh]">
        <div className="p-4 border-b border-brand-outline-variant flex items-center justify-between sticky top-0 bg-brand-surface z-10 rounded-t-2xl">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-brand-error/10 border border-brand-error/20 flex items-center justify-center">
              <ShieldAlert className="w-4 h-4 text-brand-error" />
            </div>
            <h3 className="text-sm font-bold text-brand-on-surface">잠금 관리자 (Lock Manager)</h3>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-brand-surface-high text-brand-on-surface-variant transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto flex-1">
          {locks.length === 0 ? (
            <div className="text-center py-10 text-brand-on-surface-variant">
              <Lock className="w-8 h-8 mx-auto mb-3 opacity-30" />
              <p className="text-sm font-medium">현재 활성화된 잠금이 없습니다.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {locks.map((lock) => {
                const acquiredAt = lock.acquiredAt || 0;
                const ttl = lock.ttlSeconds || 15;
                const expiresAt = acquiredAt + ttl;
                const remaining = Math.max(0, expiresAt - now);
                const isBlinking = remaining > 0 && remaining <= 5; // Blink if 5s or less remaining

                return (
                  <div
                    key={lock.itemId}
                    className="flex items-center justify-between p-3 border border-brand-outline-variant rounded-xl bg-brand-surface-lowest"
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-full bg-brand-surface-high border border-brand-outline flex items-center justify-center ${isBlinking ? 'animate-pulse border-brand-error' : ''}`}>
                        <Lock className={`w-4 h-4 ${isBlinking ? 'text-brand-error' : 'text-brand-on-surface-variant'}`} />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="text-xs font-bold text-brand-on-surface">
                            {lock.userName} <span className="text-brand-on-surface-variant font-normal">({lock.userId})</span>
                          </p>
                        </div>
                        <p className="text-[10px] text-brand-primary mt-1 font-mono">
                          아이템 ID: {lock.itemId}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="text-right">
                        <p className="text-[10px] text-brand-on-surface-variant">잔여 시간</p>
                        <p className={`text-xs font-bold ${isBlinking ? 'text-brand-error' : 'text-brand-on-surface'}`}>
                          {remaining}초
                        </p>
                      </div>
                      <button
                        onClick={() => onForceUnlock(lock.itemId, lock.userId)}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-error/10 text-brand-error hover:bg-brand-error/20 border border-brand-error/30 rounded-lg text-xs font-semibold transition-colors"
                      >
                        <Unlock className="w-3.5 h-3.5" /> 강제 해제
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
