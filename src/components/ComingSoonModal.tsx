import React from 'react';
import { Clock, X } from 'lucide-react';

interface ComingSoonModalProps {
  isOpen: boolean;
  onClose: () => void;
  featureName?: string;
}

export default function ComingSoonModal({ isOpen, onClose, featureName }: ComingSoonModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/70 z-[9999] flex items-center justify-center p-4">
      <div className="bg-brand-surface border border-brand-outline-variant rounded-xl shadow-2xl max-w-sm w-full p-6 animate-fade-slide-up flex flex-col relative">
        <button 
          onClick={onClose}
          className="absolute top-4 right-4 text-brand-on-surface-variant hover:text-brand-on-surface transition-colors"
        >
          <X className="w-5 h-5" />
        </button>
        
        <div className="flex flex-col items-center text-center mt-2">
          <div className="w-12 h-12 rounded-full bg-brand-primary/10 flex items-center justify-center mb-4">
            <Clock className="w-6 h-6 text-brand-primary" />
          </div>
          
          <h2 className="text-xl font-bold text-brand-on-surface mb-2">
            준비 중인 기능입니다
          </h2>
          
          <p className="text-sm text-brand-on-surface-variant mb-6">
            {featureName ? (
              <>
                <span className="font-semibold text-brand-primary">{featureName}</span> 기능은 아직 개발 중입니다. 곧 만나보실 수 있습니다!
              </>
            ) : (
              "선택하신 기능은 아직 개발 중입니다. 곧 만나보실 수 있습니다!"
            )}
          </p>
          
          <button 
            onClick={onClose}
            className="w-full py-2.5 bg-brand-surface-high hover:bg-brand-surface-highest border border-brand-outline-variant text-brand-on-surface rounded-lg font-semibold text-sm transition-colors"
          >
            확인
          </button>
        </div>
      </div>
    </div>
  );
}
