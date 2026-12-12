import { Undo2 } from 'lucide-react';

interface UndoToastProps {
  message: string;
  onUndo: () => void;
  onDismiss: () => void;
}

export function UndoToast({ message, onUndo, onDismiss }: UndoToastProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="undo-toast"
      className="fixed left-4 right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:left-auto md:right-6 md:bottom-6 md:w-auto md:min-w-[290px] md:max-w-sm z-50"
    >
      <div className="flex items-center justify-between gap-3 rounded-2xl bg-slate-900 dark:bg-slate-100 text-slate-50 dark:text-slate-900 px-4 py-1.5 shadow-lg border border-slate-800 dark:border-slate-200">
        <span className="text-sm font-medium truncate">{message}</span>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onUndo}
            className="min-h-[44px] px-3 inline-flex items-center gap-1.5 rounded-xl text-sm font-semibold text-teal-300 dark:text-teal-700 hover:bg-white/10 dark:hover:bg-slate-900/10 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-400"
          >
            <Undo2 className="w-4 h-4" aria-hidden="true" />
            <span>Undo</span>
          </button>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss notification"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-sm text-slate-400 dark:text-slate-600 hover:text-white dark:hover:text-slate-900"
          >
            ×
          </button>
        </div>
      </div>
    </div>
  );
}
