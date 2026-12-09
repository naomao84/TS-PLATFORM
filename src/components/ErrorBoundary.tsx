import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { Button } from '../shared/ui/Button';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      error: null
    };
  }

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Uncaught error:", error, errorInfo);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div
          data-ui-v2="error-boundary"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[rgba(15,23,42,0.55)] backdrop-blur-sm p-4"
        >
          <div className="bg-[var(--surface-default)] shadow-lg border border-[var(--border-default)] rounded-xl max-w-md w-full p-6 animate-fade-scale flex flex-col items-center text-center">
            <div className="w-12 h-12 rounded-full bg-[var(--status-danger-soft-bg)] border border-[var(--status-danger-border)] flex items-center justify-center mb-4">
              <AlertCircle className="w-6 h-6 text-[var(--status-danger-fg)]" />
            </div>
            <h2 className="type-section-title text-[var(--fg-primary)] mb-2">예상치 못한 오류가 발생했습니다</h2>
            <p className="type-grid-cell text-[var(--fg-secondary)] mb-6 text-left w-full bg-[var(--surface-subtle)] border border-[var(--border-default)] p-3 rounded-lg overflow-auto max-h-32 font-mono break-all">
              {this.state.error?.message || '알 수 없는 오류'}
            </p>
            <div className="flex justify-center w-full">
              <Button
                variant="primary"
                onClick={() => window.location.reload()}
                className="w-full sm:w-auto px-6"
                leftIcon={<RefreshCw className="w-4 h-4" />}
              >
                앱 다시 시작
              </Button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
