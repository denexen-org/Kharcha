import { RefreshCw, X } from 'lucide-react';

interface PWAUpdateBannerProps {
  visible: boolean;
  onReload: () => void;
  onDismiss: () => void;
}

export function PWAUpdateBanner({ visible, onReload, onDismiss }: PWAUpdateBannerProps) {
  if (!visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="border-b border-teal-700/20 dark:border-teal-500/30 bg-teal-700 dark:bg-teal-800 text-white"
    >
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-1.5 flex items-center justify-between gap-2 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))]">
        <p className="text-xs sm:text-sm font-medium leading-snug">
          New version available
        </p>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onReload}
            className="min-h-[44px] px-3 inline-flex items-center gap-1.5 rounded-xl bg-white text-teal-800 hover:bg-teal-50 text-xs sm:text-sm font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reload</span>
          </button>

          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss update notification"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-teal-100 hover:bg-teal-600/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
