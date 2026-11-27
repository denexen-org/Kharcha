import { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  LogOut,
  Play,
  RotateCcw,
  Terminal,
  UserRound,
  XCircle,
} from 'lucide-react';
import type { Expense, ExpenseCategory, FavoriteItem, UserSettings } from '../types/models';
import type { BudgetCycleRange } from '../utils/dates';
import {
  PARSER_SELF_TEST_CASES,
  runParserSelfTest,
  type ParserSelfTestCase,
  type ParserSelfTestResult,
} from '../lib/parseExpense';
import { formatInr } from '../utils/money';
import { BudgetSettingsSection } from '../components/settings/BudgetSettingsSection';
import { CategorySettingsSection } from '../components/settings/CategorySettingsSection';
import { FavoritesSettingsSection } from '../components/settings/FavoritesSettingsSection';
import { DataManagementSection } from '../components/settings/DataManagementSection';
import { NotesImportSection } from '../components/settings/NotesImportSection';

interface SettingsPageProps {
  uid: string;
  todayDate: string;
  userDisplayName: string | null;
  userEmail: string | null;
  settings: UserSettings;
  loadingSettings?: boolean;
  settingsError?: string | null;
  onRetrySettings?: () => void;
  currentCycle: BudgetCycleRange;
  currentCycleExpenses: Expense[];
  visibleCategories: ExpenseCategory[];
  onSaveBudgetAndCycle: (monthlyBudgetPaise: number, cycleStartDay: number) => Promise<void>;
  onAddCategory: (name: string) => Promise<void>;
  onRenameCategory: (oldName: string, newName: string) => Promise<void>;
  onToggleCategoryHidden: (name: string, hidden: boolean) => Promise<void>;
  onSaveFavorites: (nextFavorites: FavoriteItem[]) => Promise<void>;
  onRestoreSettings: (restored: Omit<UserSettings, 'uid' | 'setupCompleted'>) => Promise<void>;
  onDataMutated: () => void;
  onSignOut: () => void;
}

function formatExpected(testCase: ParserSelfTestCase): string {
  const { expected } = testCase;
  if (!expected.ok) {
    return expected.reason ? `Reject (${expected.reason})` : 'Reject';
  }
  const base = `${expected.item} · ${formatInr(expected.amountPaise)} · ${expected.category}`;
  return expected.needsConfirmation ? `${base} (confirm)` : base;
}

function formatActual(result: ParserSelfTestResult): string {
  const { actual } = result;
  if (!actual.ok) {
    return `Reject (${actual.reason}): ${actual.error}`;
  }
  const base = `${actual.item} · ${formatInr(actual.amountPaise)} · ${actual.category}`;
  return actual.needsConfirmation ? `${base} (confirm)` : base;
}

export function SettingsPage({
  uid,
  todayDate,
  userDisplayName,
  userEmail,
  settings,
  loadingSettings = false,
  settingsError = null,
  onRetrySettings,
  currentCycle,
  currentCycleExpenses,
  visibleCategories,
  onSaveBudgetAndCycle,
  onAddCategory,
  onRenameCategory,
  onToggleCategoryHidden,
  onSaveFavorites,
  onRestoreSettings,
  onDataMutated,
  onSignOut,
}: SettingsPageProps) {
  const [results, setResults] = useState<ParserSelfTestResult[] | null>(null);
  const learnedEntries = Object.entries(settings.learnedCategories);

  const handleRunSelfTest = () => {
    setResults(runParserSelfTest(PARSER_SELF_TEST_CASES));
  };

  const passedCount = results ? results.filter((r) => r.passed).length : 0;
  const totalCount = results ? results.length : PARSER_SELF_TEST_CASES.length;
  const allPassed = results !== null && passedCount === totalCount;

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
          Settings
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Budget, categories, favorites, CSV/JSON backups, Notes import, and account.
        </p>
      </div>

      {loadingSettings && (
        <div
          role="status"
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3 flex items-center gap-2.5 text-xs font-medium text-slate-600 dark:text-slate-300"
        >
          <Loader2 className="w-4 h-4 animate-spin text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
          <span>Loading your saved settings…</span>
        </div>
      )}

      {settingsError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertCircle className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-xs font-medium text-rose-800 dark:text-rose-200">{settingsError}</p>
          </div>
          {onRetrySettings && (
            <button
              type="button"
              onClick={onRetrySettings}
              className="min-h-[36px] px-3 inline-flex items-center gap-1.5 rounded-lg border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-900 text-xs font-semibold text-rose-800 dark:text-rose-200 hover:bg-rose-50 dark:hover:bg-rose-950/50 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}

      {/* Data export, backup & restore */}
      <DataManagementSection
        uid={uid}
        todayDate={todayDate}
        settings={settings}
        currentCycle={currentCycle}
        currentCycleExpenses={currentCycleExpenses}
        onRestoreSettings={onRestoreSettings}
        onDataMutated={onDataMutated}
      />

      {/* Import from Notes */}
      <NotesImportSection
        uid={uid}
        todayDate={todayDate}
        categoryRules={settings.categoryRules}
        learnedCategories={settings.learnedCategories}
        onImportComplete={onDataMutated}
      />

      {/* Monthly budget & cycle start day */}
      <BudgetSettingsSection
        todayDate={todayDate}
        monthlyBudgetPaise={settings.monthlyBudgetPaise}
        cycleStartDay={settings.cycleStartDay}
        onSaveBudgetAndCycle={onSaveBudgetAndCycle}
      />

      {/* Quick-add favorites (add/remove/reorder) */}
      <FavoritesSettingsSection
        favorites={settings.favorites}
        availableCategories={visibleCategories}
        onSaveFavorites={onSaveFavorites}
      />

      {/* Category list (add/rename/hide) */}
      <CategorySettingsSection
        categories={settings.categories}
        onAddCategory={onAddCategory}
        onRenameCategory={onRenameCategory}
        onToggleCategoryHidden={onToggleCategoryHidden}
      />

      {/* Remembered categories */}
      <section
        aria-label="Remembered categories"
        className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-2.5"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Remembered item categories
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {learnedEntries.length} saved
          </span>
        </div>

        {learnedEntries.length === 0 ? (
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Change any expense&apos;s category when editing and Kharcha will save that preference to your account.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800">
            {learnedEntries.map(([itemKey, category]) => (
              <li
                key={itemKey}
                className="py-2 flex items-center justify-between gap-3 text-sm"
              >
                <span className="font-medium text-slate-900 dark:text-slate-100 capitalize truncate">
                  {itemKey}
                </span>
                <span className="text-slate-600 dark:text-slate-400 shrink-0">
                  {category}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Account & Sign out */}
      <section
        aria-label="Account"
        className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400 flex items-center justify-center shrink-0">
            <UserRound className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
              {userDisplayName || 'Signed in with Google'}
            </p>
            {userEmail && (
              <p className="text-xs text-slate-600 dark:text-slate-400 truncate">
                {userEmail}
              </p>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onSignOut}
          className="min-h-[44px] px-4 inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:border-rose-300 dark:hover:border-rose-700 hover:text-rose-700 dark:hover:text-rose-400 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
        >
          <LogOut className="w-4 h-4" aria-hidden="true" />
          <span>Sign out</span>
        </button>
      </section>

      {/* Developer section with Run self-test */}
      <section
        aria-label="Developer tools"
        className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center shrink-0">
              <Terminal className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Developer
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Verify {PARSER_SELF_TEST_CASES.length} parser and category cases directly in the browser.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleRunSelfTest}
            className="min-h-[44px] px-4 inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 active:scale-[0.98] dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-semibold whitespace-nowrap shrink-0 transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
          >
            {results ? (
              <>
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                <span>Re-run self-test</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4" aria-hidden="true" />
                <span>Run self-test</span>
              </>
            )}
          </button>
        </div>

        {results && (
          <div data-testid="self-test-results" className="space-y-3 pt-1">
            <div
              className={`flex items-center justify-between gap-3 rounded-xl px-3.5 py-2.5 border ${
                allPassed
                  ? 'bg-teal-50/70 dark:bg-teal-950/40 border-teal-200 dark:border-teal-800 text-teal-900 dark:text-teal-200'
                  : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-900 dark:text-rose-200'
              }`}
            >
              <div className="flex items-center gap-2 text-sm font-semibold">
                {allPassed ? (
                  <CheckCircle2 className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
                ) : (
                  <XCircle className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0" aria-hidden="true" />
                )}
                <span>{allPassed ? 'All self-tests passed' : 'Some self-tests failed'}</span>
              </div>
              <span data-testid="self-test-summary" className="text-sm font-semibold tabular-nums">
                {passedCount} / {totalCount} passed
              </span>
            </div>

            <ul className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              {results.map((result, index) => (
                <li
                  key={result.testCase.id}
                  className="p-3.5 bg-white dark:bg-slate-900/60 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-xs font-medium text-slate-400 dark:text-slate-500 tabular-nums mr-1.5">
                        {index + 1}.
                      </span>
                      <code className="text-xs sm:text-sm font-mono font-medium text-slate-900 dark:text-slate-100 break-all">
                        {result.testCase.label ?? `"${result.testCase.input}"`}
                      </code>
                    </div>

                    <span
                      className={`inline-flex items-center gap-1 text-xs font-semibold shrink-0 ${
                        result.passed
                          ? 'text-teal-700 dark:text-teal-400'
                          : 'text-rose-700 dark:text-rose-400'
                      }`}
                    >
                      {result.passed ? (
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{result.passed ? 'Pass' : 'Fail'}</span>
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 sm:gap-3 text-xs text-slate-600 dark:text-slate-400">
                    <p className="min-w-0 break-words">
                      <span className="font-medium text-slate-500 dark:text-slate-400">Expected: </span>
                      <span className="tabular-nums">{formatExpected(result.testCase)}</span>
                    </p>
                    <p className="min-w-0 break-words">
                      <span className="font-medium text-slate-500 dark:text-slate-400">Actual: </span>
                      <span className="tabular-nums">{formatActual(result)}</span>
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </div>
  );
}
