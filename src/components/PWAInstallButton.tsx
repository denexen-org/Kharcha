import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useSheetBackNavigation } from '../hooks/useSheetBackNavigation';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, iosContext, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useSheetBackNavigation(showIOSGuide, () => setShowIOSGuide(false));

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        aria-label="Install Kharcha to home screen"
        className="min-h-[44px] px-3 inline-flex items-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
      >
        <Download className="w-4 h-4" aria-hidden="true" />
        <span>Install</span>
      </button>
    );
  }

  if (isIOS) {
    const needsSafari = iosContext === 'ios-other-browser' || iosContext === 'ios-in-app';
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          aria-label="How to install Kharcha on iPhone"
          className="min-h-[44px] px-3 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
        >
          <Share className="w-4 h-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
          <span>Install</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 sm:p-4"
            onClick={(event) => {
              if (event.target === event.currentTarget) setShowIOSGuide(false);
            }}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="ios-install-title"
              className="w-full sm:max-w-sm rounded-t-2xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-xl space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h2
                  id="ios-install-title"
                  className="text-base font-bold text-slate-900 dark:text-slate-50"
                >
                  Add Kharcha to Home Screen
                </h2>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label="Close install instructions"
                  className="min-h-[44px] min-w-[44px] -mr-2 inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>

              {needsSafari ? (
                <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  iPhone only lets <strong>Safari</strong> install web apps to your Home Screen.
                  Open <strong className="break-all">kharcha-daily.vercel.app</strong> in Safari,
                  then tap <strong>Share</strong> and choose <strong>Add to Home Screen</strong>.
                </p>
              ) : (
                <ol className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed space-y-1.5 list-decimal list-inside">
                  <li>
                    Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.
                  </li>
                  <li>
                    Scroll down and tap <strong>Add to Home Screen</strong>.
                  </li>
                  <li>
                    Tap <strong>Add</strong> to launch Kharcha full-screen.
                  </li>
                </ol>
              )}

              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full min-h-[44px] rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-semibold"
              >
                Got it
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
