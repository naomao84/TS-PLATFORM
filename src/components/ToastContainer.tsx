import React from 'react';
import { X } from 'lucide-react';

interface Toast {
  id: string;
  title: string;
  desc?: string;
  type?: 'success' | 'error' | 'info';
}

interface ToastContainerProps {
  toasts: Toast[];
  onClose: (id: string) => void;
}

export default function ToastContainer({ toasts, onClose }: ToastContainerProps) {
  return (
    <div className="fixed bottom-4 right-4 z-[9999] flex flex-col gap-2 pointer-events-none">
      {toasts.map((toast, idx) => (
        <div key={toast.id ? `${toast.id}-${idx}` : `toast-${idx}`} className="bg-brand-surface border border-brand-outline-variant shadow-lg rounded-lg p-4 pointer-events-auto min-w-[300px] flex justify-between items-start animate-fade-slide-up">
          <div className="flex flex-col">
            <span className="font-bold text-brand-on-surface text-sm">{toast.title}</span>
            {toast.desc && <span className="text-brand-on-surface-variant text-xs mt-1">{toast.desc}</span>}
          </div>
          <button onClick={() => onClose(toast.id)} className="text-brand-on-surface-variant hover:text-brand-on-surface ml-4">
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
