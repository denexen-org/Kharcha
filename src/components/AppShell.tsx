import type { ReactNode } from 'react';
import { CalendarDays, Clock, Moon, PieChart, Settings, Sun, Wallet, WifiOff } from 'lucide-react';
import type { TabId } from '../types/models';
import { IOSInstallBanner } from './IOSInstallBanner';
import { PWAInstallButton } from './PWAInstallButton';
import { PWAUpdateBanner } from './PWAUpdateBanner';

interface AppShellProps {
  activeTab: TabId;
  onTabChange: (tab: TabId) => void;
  isDark: boolean;
  isOffline?: boolean;
  hasPendingOfflineWrites?: boolean;
  updateAvailable?: boolean;
  onApplyUpdate?: () => void;
  onDismissUpdate?: () => void;
  onToggleTheme: () => void;
  children: ReactNode;
}

const NAV_ITEMS: { id: TabId; label: string; icon: typeof CalendarDays }[] = [
  { id: 'today', label: 'Today', icon: CalendarDays },
  { id: 'money', label: 'Money', icon: Wallet },
  { id: 'history', label: 'History', icon: Clock },
  { id: 'summary', label: 'Summary', icon: PieChart },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function AppShell({
  activeTab,
  onTabChange,
  isDark,
  isOffline = false,
  hasPendingOfflineWrites = false,
  updateAvailable = false,
  onApplyUpdate,
  onDismissUpdate,
  onToggleTheme,
  children,
}: AppShellProps) {
  return (
    <div className="min-h-[100dvh] bg-slate-50 text-slate-900 dark:bg-[#090D16] dark:text-slate-50">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2.5 focus:rounded-xl focus:bg-teal-700 focus:text-white focus:text-sm focus:font-semibold focus:shadow-lg"
      >
        Skip to main content
      </a>

      {/* Desktop top bar */}
      <header className="hidden md:block border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="max-w-5xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => onTabChange('today')}
            className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0 min-h-[44px] inline-flex items-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 rounded-md"
          >
            Kharcha
          </button>

          <nav aria-label="Primary navigation" className="flex items-center gap-6">
            {NAV_ITEMS.map(({ id, label }) => {
              const isActive = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onTabChange(id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`relative min-h-[44px] px-2 text-sm font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 rounded-md ${
                    isActive
                      ? 'text-teal-700 dark:text-teal-400 font-semibold'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {label}
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute left-2 right-2 bottom-0 h-0.5 bg-teal-700 dark:bg-teal-400 rounded-full"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="min-h-[44px] px-3.5 inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-medium text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
            >
              {isDark ? <Sun className="w-4 h-4" aria-hidden="true" /> : <Moon className="w-4 h-4" aria-hidden="true" />}
              <span>{isDark ? 'Light' : 'Dark'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile compact header with iOS status-bar safe area */}
      <header className="md:hidden border-b border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 pt-[env(safe-area-inset-top)]">
        <div className="pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] h-12 flex items-center justify-between">
          <button
            type="button"
            onClick={() => onTabChange('today')}
            className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap min-h-[44px] inline-flex items-center"
          >
            Kharcha
          </button>

          <div className="flex items-center gap-1.5">
            <PWAInstallButton />
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="min-h-[44px] min-w-[44px] -mr-2 inline-flex items-center justify-center rounded-xl text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
            >
              {isDark ? <Sun className="w-5 h-5" aria-hidden="true" /> : <Moon className="w-5 h-5" aria-hidden="true" />}
            </button>
          </div>
        </div>
      </header>

      <PWAUpdateBanner
        visible={updateAvailable}
        onReload={() => onApplyUpdate?.()}
        onDismiss={() => onDismissUpdate?.()}
      />

      <IOSInstallBanner />

      {(isOffline || hasPendingOfflineWrites) && (
        <div
          role="status"
          data-testid="offline-banner"
          className="border-b border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/60"
        >
          <div className="max-w-5xl mx-auto pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] md:px-6 py-2 flex items-center gap-2 text-xs font-medium text-amber-950 dark:text-amber-100">
            <WifiOff className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" aria-hidden="true" />
            <span>
              {isOffline
                ? 'Offline — will sync automatically when you reconnect.'
                : 'Syncing offline changes…'}
            </span>
          </div>
        </div>
      )}

      {/* Main content area */}
      <main
        id="main-content"
        className="max-w-5xl mx-auto pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] md:px-6 pt-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:py-8"
      >
        {children}
      </main>

      {/* Mobile fixed bottom tab bar with iOS home-indicator safe area */}
      <nav
        aria-label="Bottom navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800"
      >
        <div className="grid grid-cols-5 h-16 max-w-lg mx-auto">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onTabChange(id)}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center min-h-[44px] min-w-[44px] gap-1 transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-teal-600 ${
                  isActive
                    ? 'text-teal-700 dark:text-teal-400'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute top-0 left-3 right-3 h-0.5 bg-teal-700 dark:bg-teal-400 rounded-b-full"
                  />
                )}
                <Icon className="w-5 h-5" strokeWidth={isActive ? 2.25 : 1.75} aria-hidden="true" />
                <span className={`text-[11px] leading-none whitespace-nowrap ${isActive ? 'font-semibold' : 'font-medium'}`}>
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
