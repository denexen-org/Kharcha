import { AlertCircle, Loader2, Moon, Sun, Wallet } from 'lucide-react';
import { IOSInstallBanner } from './IOSInstallBanner';
import { PWAInstallButton } from './PWAInstallButton';
import { PWAUpdateBanner } from './PWAUpdateBanner';

interface SignInScreenProps {
  signingIn: boolean;
  error: string | null;
  isDark: boolean;
  isIosStandalone?: boolean;
  updateAvailable?: boolean;
  onApplyUpdate?: () => void;
  onDismissUpdate?: () => void;
  onToggleTheme: () => void;
  onSignIn: () => void;
  onSignInRedirect?: () => void;
}

export function SignInScreen({
  signingIn,
  error,
  isDark,
  isIosStandalone = false,
  updateAvailable = false,
  onApplyUpdate,
  onDismissUpdate,
  onToggleTheme,
  onSignIn,
  onSignInRedirect,
}: SignInScreenProps) {
  return (
    <div className="min-h-[100dvh] bg-slate-50 text-slate-900 dark:bg-[#090D16] dark:text-slate-50 flex flex-col">
      <header className="pt-[env(safe-area-inset-top)]">
        <div className="pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:px-6 h-14 flex items-center justify-end gap-2 max-w-5xl w-full mx-auto">
          <PWAInstallButton />
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
          >
            {isDark ? <Sun className="w-5 h-5" aria-hidden="true" /> : <Moon className="w-5 h-5" aria-hidden="true" />}
          </button>
        </div>
      </header>

      <PWAUpdateBanner
        visible={updateAvailable}
        onReload={() => onApplyUpdate?.()}
        onDismiss={() => onDismissUpdate?.()}
      />

      <IOSInstallBanner />

      <main className="flex-1 flex items-center justify-center px-4 pb-[max(3rem,env(safe-area-inset-bottom))]">
        <section
          aria-label="Sign in to Kharcha"
          className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 sm:p-7 space-y-6"
        >
          <div className="space-y-3 text-center">
            <div className="w-12 h-12 rounded-2xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400 flex items-center justify-center mx-auto">
              <Wallet className="w-6 h-6" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
                Kharcha
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Log daily expenses in seconds and keep your ₹ totals synced across phone and laptop.
              </p>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 dark:border-rose-800/80 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-3 flex items-start gap-2.5 text-left"
            >
              <AlertCircle
                className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <p className="text-xs font-medium text-rose-800 dark:text-rose-200 leading-relaxed">
                {error}
              </p>
            </div>
          )}

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={onSignIn}
              disabled={signingIn}
              className="w-full min-h-[48px] px-4 inline-flex items-center justify-center gap-3 rounded-xl bg-teal-700 hover:bg-teal-800 active:scale-[0.99] disabled:opacity-70 disabled:cursor-not-allowed dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-semibold transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
            >
              {signingIn ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Signing in…</span>
                </>
              ) : (
                <>
                  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="currentColor"
                      d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.46-1.69 4.28-5.27 4.28-3.17 0-5.76-2.62-5.76-5.86s2.59-5.86 5.76-5.86c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 4.1 14.69 3.2 12.17 3.2 7.21 3.2 3.2 7.21 3.2 12.17s4.01 8.97 8.97 8.97c5.18 0 8.61-3.64 8.61-8.77 0-.59-.06-1.04-.14-1.27z"
                    />
                  </svg>
                  <span>Continue with Google</span>
                </>
              )}
            </button>

            {isIosStandalone && onSignInRedirect && (
              <button
                type="button"
                onClick={onSignInRedirect}
                disabled={signingIn}
                className="w-full min-h-[44px] px-4 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-60 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
              >
                Having trouble? Try full-page sign-in
              </button>
            )}
          </div>

          <p className="text-center text-xs text-slate-500 dark:text-slate-400">
            Your expenses stay private to your Google account.
          </p>
        </section>
      </main>
    </div>
  );
}
