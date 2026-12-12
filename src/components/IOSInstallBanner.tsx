import { Compass, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export function IOSInstallBanner() {
  const { isInstalled, installPromptMode, dismissHint } = usePWAInstall();

  if (
    isInstalled ||
    (installPromptMode !== 'ios-safari-hint' && installPromptMode !== 'ios-open-in-safari')
  ) {
    return null;
  }

  const isSafari = installPromptMode === 'ios-safari-hint';

  return (
    <div
      role="status"
      aria-label="Install Kharcha on iPhone"
      className="border-b border-teal-200/80 dark:border-teal-900/70 bg-teal-50/90 dark:bg-teal-950/40"
    >
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-2 flex items-center justify-between gap-2 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))]">
        <div className="flex items-center gap-2.5 min-w-0">
          {isSafari ? (
            <Share
              className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0"
              aria-hidden="true"
            />
          ) : (
            <Compass
              className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0"
              aria-hidden="true"
            />
          )}
          <p className="text-xs sm:text-sm font-medium text-teal-950 dark:text-teal-100 leading-snug">
            {isSafari ? (
              <>
                Install: tap <strong>Share</strong>, then <strong>Add to Home Screen</strong>.
              </>
            ) : (
              <>
                To install on iPhone, open this page in <strong>Safari</strong>, then tap{' '}
                <strong>Share</strong> &rarr; <strong>Add to Home Screen</strong>.
              </>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={dismissHint}
          aria-label="Dismiss install hint"
          className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-teal-800 dark:text-teal-200 hover:bg-teal-100 dark:hover:bg-teal-900/60 shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
