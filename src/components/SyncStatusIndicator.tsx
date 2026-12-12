import { AlertCircle, Check, CloudOff, Loader2, RefreshCw } from 'lucide-react';
import type { SyncStatus } from '../types/models';

interface SyncStatusIndicatorProps {
  status: SyncStatus;
  errorMessage?: string | null;
  onRetry?: () => void;
}

export function SyncStatusIndicator({
  status,
  errorMessage,
  onRetry,
}: SyncStatusIndicatorProps) {
  if (status === 'idle') return null;

  if (status === 'offline-pending') {
    return (
      <span
        data-testid="sync-status"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 dark:text-amber-300 whitespace-nowrap"
      >
        <CloudOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Offline — will sync</span>
      </span>
    );
  }

  if (status === 'saving') {
    return (
      <span
        data-testid="sync-status"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap"
      >
        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
        <span>Saving…</span>
      </span>
    );
  }

  if (status === 'saved') {
    return (
      <span
        data-testid="sync-status"
        className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 dark:text-teal-400 whitespace-nowrap"
      >
        <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Saved</span>
      </span>
    );
  }

  return (
    <div
      data-testid="sync-status"
      role="alert"
      className="mt-3 rounded-xl border border-rose-200 dark:border-rose-800/80 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 flex items-center justify-between gap-2"
    >
      <div className="flex items-start gap-2 min-w-0">
        <AlertCircle
          className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5"
          aria-hidden="true"
        />
        <div className="min-w-0">
          <p className="text-xs font-semibold text-rose-800 dark:text-rose-200">
            Couldn&apos;t save
          </p>
          {errorMessage && (
            <p className="text-xs text-rose-700 dark:text-rose-300/90 leading-snug">
              {errorMessage}
            </p>
          )}
        </div>
      </div>

      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="min-h-[44px] px-3 inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-700 text-xs font-semibold text-rose-800 dark:text-rose-200 hover:bg-rose-100/60 dark:hover:bg-rose-900/40 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
        >
          <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Retry</span>
        </button>
      )}
    </div>
  );
}
