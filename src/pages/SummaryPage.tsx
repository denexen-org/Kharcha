import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Minus,
  PieChart,
  RotateCcw,
} from 'lucide-react';
import type { CategoryBudgetMap, Expense } from '../types/models';
import {
  buildRecentBudgetCycles,
  formatDisplayDate,
  getBudgetCycleKey,
  getPreviousBudgetCycle,
  type BudgetCycleRange,
} from '../utils/dates';
import { formatInr } from '../utils/money';
import {
  calculateBudgetMetrics,
  computeCategoryBreakdown,
  computeDailySpending,
  getMostFrequentItems,
  getTopBiggestExpenses,
} from '../lib/summary';
import {
  computeCycleComparison,
  evaluateCategoryBudgets,
} from '../lib/spendingInsights';
import { fetchExpensesForRange } from '../firebase/expenses';
import { getFriendlyFirestoreMessage } from '../firebase/errors';

interface SummaryPageProps {
  uid: string;
  todayDate: string;
  monthlyBudgetPaise: number;
  categoryBudgets: CategoryBudgetMap;
  currentCycle: BudgetCycleRange;
  currentCycleExpenses: Expense[];
  loadingCurrentCycle: boolean;
  currentCycleError?: string | null;
  onRetryCurrentCycle?: () => void;
  cacheVersion?: number;
  applyOptimisticForRange: (base: Expense[], cycle: BudgetCycleRange) => Expense[];
  onEditExpense: (expense: Expense) => void;
}

function formatSignedDelta(deltaPaise: number): string {
  if (deltaPaise === 0) return '₹0';
  return `${deltaPaise > 0 ? '+' : '-'}${formatInr(Math.abs(deltaPaise))}`;
}

function formatSignedPercent(percent: number | null): string {
  if (percent === null) return 'New';
  if (percent === 0) return '0%';
  return `${percent > 0 ? '+' : ''}${percent}%`;
}

export function SummaryPage({
  uid,
  todayDate,
  monthlyBudgetPaise,
  categoryBudgets,
  currentCycle,
  currentCycleExpenses,
  loadingCurrentCycle,
  currentCycleError = null,
  onRetryCurrentCycle,
  cacheVersion = 0,
  applyOptimisticForRange,
  onEditExpense,
}: SummaryPageProps) {
  const cycleOptions = useMemo(() => buildRecentBudgetCycles(currentCycle, 18), [currentCycle]);
  const currentCycleKey = getBudgetCycleKey(currentCycle);

  const [selectedCycleKey, setSelectedCycleKey] = useState<string>(currentCycleKey);
  const [olderCache, setOlderCache] = useState<Record<string, Expense[]>>({});
  const [loadingSelectedOlder, setLoadingSelectedOlder] = useState(false);
  const [loadingPreviousCycle, setLoadingPreviousCycle] = useState(false);
  const [previousCycleError, setPreviousCycleError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const [selectedDayIso, setSelectedDayIso] = useState<string | null>(null);

  useEffect(() => {
    setSelectedCycleKey(currentCycleKey);
    setOlderCache({});
    setPreviousCycleError(null);
    setSelectedDayIso(null);
  }, [uid, currentCycleKey]);

  useEffect(() => {
    if (cacheVersion > 0) {
      setOlderCache({});
      setPreviousCycleError(null);
    }
  }, [cacheVersion]);

  const selectedCycleIndex = Math.max(
    0,
    cycleOptions.findIndex((cycle) => getBudgetCycleKey(cycle) === selectedCycleKey)
  );
  const selectedCycle = cycleOptions[selectedCycleIndex] ?? currentCycle;
  const isCurrentCycle = getBudgetCycleKey(selectedCycle) === currentCycleKey;
  const previousCycle = useMemo(() => getPreviousBudgetCycle(selectedCycle), [selectedCycle]);
  const previousCycleKey = getBudgetCycleKey(previousCycle);
  const isPreviousCurrentCycle = previousCycleKey === currentCycleKey;

  // Lazy-load older cycles ONLY when selected
  useEffect(() => {
    if (isCurrentCycle) {
      setLoadError(null);
      return;
    }

    const key = getBudgetCycleKey(selectedCycle);
    if (olderCache[key] !== undefined) {
      setLoadError(null);
      return;
    }

    let cancelled = false;
    setLoadingSelectedOlder(true);
    setLoadError(null);

    void fetchExpensesForRange(uid, selectedCycle.startDate, selectedCycle.endDate)
      .then((items) => {
        if (!cancelled) {
          setOlderCache((prev) => ({ ...prev, [key]: items }));
          setLoadingSelectedOlder(false);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadingSelectedOlder(false);
          setLoadError(getFriendlyFirestoreMessage(error));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [uid, isCurrentCycle, selectedCycle, olderCache, retryTick]);

  // Lazy-load immediately preceding cycle once into olderCache for Cycle Comparison
  useEffect(() => {
    if (isPreviousCurrentCycle) {
      setLoadingPreviousCycle(false);
      setPreviousCycleError(null);
      return;
    }
    if (olderCache[previousCycleKey] !== undefined) {
      setLoadingPreviousCycle(false);
      setPreviousCycleError(null);
      return;
    }

    let cancelled = false;
    setLoadingPreviousCycle(true);
    setPreviousCycleError(null);

    void fetchExpensesForRange(uid, previousCycle.startDate, previousCycle.endDate)
      .then((items) => {
        if (!cancelled) {
          setOlderCache((prev) => ({ ...prev, [previousCycleKey]: items }));
          setLoadingPreviousCycle(false);
          setPreviousCycleError(null);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadingPreviousCycle(false);
          setPreviousCycleError(getFriendlyFirestoreMessage(error));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [uid, isPreviousCurrentCycle, previousCycle, previousCycleKey, olderCache, retryTick]);

  const activeCycleExpenses = useMemo(() => {
    if (isCurrentCycle) {
      return currentCycleExpenses;
    }
    const rawOlder = olderCache[getBudgetCycleKey(selectedCycle)] ?? [];
    return applyOptimisticForRange(rawOlder, selectedCycle);
  }, [isCurrentCycle, currentCycleExpenses, olderCache, selectedCycle, applyOptimisticForRange]);

  const previousCycleExpenses = useMemo(() => {
    if (isPreviousCurrentCycle) {
      return currentCycleExpenses;
    }
    const rawPrev = olderCache[previousCycleKey] ?? [];
    return applyOptimisticForRange(rawPrev, previousCycle);
  }, [
    isPreviousCurrentCycle,
    currentCycleExpenses,
    olderCache,
    previousCycleKey,
    previousCycle,
    applyOptimisticForRange,
  ]);

  const totalSpentPaise = useMemo(
    () => activeCycleExpenses.reduce((sum, item) => sum + item.amountPaise, 0),
    [activeCycleExpenses]
  );

  const budgetMetrics = useMemo(
    () =>
      calculateBudgetMetrics({
        monthlyBudgetPaise,
        spentCyclePaise: totalSpentPaise,
        cycle: selectedCycle,
        todayDate,
      }),
    [monthlyBudgetPaise, totalSpentPaise, selectedCycle, todayDate]
  );

  const categoryRows = useMemo(
    () => computeCategoryBreakdown(activeCycleExpenses),
    [activeCycleExpenses]
  );

  const categoryBudgetEval = useMemo(
    () =>
      evaluateCategoryBudgets({
        expenses: activeCycleExpenses,
        categoryBudgets,
      }),
    [activeCycleExpenses, categoryBudgets]
  );

  const cycleComparison = useMemo(
    () =>
      computeCycleComparison({
        currentExpenses: activeCycleExpenses,
        previousExpenses: previousCycleExpenses,
      }),
    [activeCycleExpenses, previousCycleExpenses]
  );

  const dailyPoints = useMemo(
    () => computeDailySpending(activeCycleExpenses, selectedCycle),
    [activeCycleExpenses, selectedCycle]
  );

  const topBiggest = useMemo(
    () => getTopBiggestExpenses(activeCycleExpenses, 5),
    [activeCycleExpenses]
  );

  const mostFrequent = useMemo(
    () => getMostFrequentItems(activeCycleExpenses, 8),
    [activeCycleExpenses]
  );

  const maxDailyPaise = useMemo(
    () => dailyPoints.reduce((max, pt) => Math.max(max, pt.totalPaise), 0),
    [dailyPoints]
  );

  const activeSpendDays = useMemo(
    () => dailyPoints.filter((pt) => pt.totalPaise > 0).length,
    [dailyPoints]
  );

  const peakDay = useMemo(() => {
    let best = dailyPoints[0] ?? null;
    for (const pt of dailyPoints) {
      if (!best || pt.totalPaise > best.totalPaise) {
        best = pt;
      }
    }
    return best;
  }, [dailyPoints]);

  const inspectedDay = useMemo(() => {
    if (selectedDayIso) {
      const found = dailyPoints.find((pt) => pt.date === selectedDayIso);
      if (found) return found;
    }
    return peakDay && peakDay.totalPaise > 0 ? peakDay : null;
  }, [selectedDayIso, dailyPoints, peakDay]);

  const isLoading = isCurrentCycle ? loadingCurrentCycle : loadingSelectedOlder;
  const canGoOlder = selectedCycleIndex < cycleOptions.length - 1;
  const canGoNewer = selectedCycleIndex > 0;

  const handleSelectCycleByIndex = (nextIndex: number) => {
    const target = cycleOptions[nextIndex];
    if (!target) return;
    setSelectedCycleKey(getBudgetCycleKey(target));
    setSelectedDayIso(null);
  };

  const midPointIndex = Math.floor(dailyPoints.length / 2);
  const startLabel = dailyPoints[0]?.shortLabel ?? '';
  const midLabel = dailyPoints[midPointIndex]?.shortLabel ?? '';
  const endLabel = dailyPoints[dailyPoints.length - 1]?.shortLabel ?? '';

  const statusColorClass =
    budgetMetrics.statusTone === 'over'
      ? 'text-rose-700 dark:text-rose-400'
      : budgetMetrics.statusTone === 'warning'
        ? 'text-amber-700 dark:text-amber-400'
        : budgetMetrics.statusTone === 'ok'
          ? 'text-teal-700 dark:text-teal-400'
          : 'text-slate-600 dark:text-slate-400';

  const barFillClass =
    budgetMetrics.statusTone === 'over'
      ? 'bg-rose-600 dark:bg-rose-500'
      : budgetMetrics.statusTone === 'warning'
        ? 'bg-amber-500 dark:bg-amber-400'
        : 'bg-teal-700 dark:bg-teal-500';

  const StatusIcon =
    budgetMetrics.statusTone === 'over' || budgetMetrics.statusTone === 'warning'
      ? AlertCircle
      : CheckCircle2;

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      {/* Header + Cycle Picker */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Summary
          </h1>
          <p className="mt-0.5 text-xs sm:text-sm text-slate-600 dark:text-slate-400 tabular-nums">
            {selectedCycle.startDate} to {selectedCycle.endDate}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!canGoOlder}
            onClick={() => handleSelectCycleByIndex(selectedCycleIndex + 1)}
            aria-label="Previous budget cycle"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-teal-600 dark:hover:border-teal-400 disabled:opacity-40 disabled:cursor-not-allowed transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>

          <select
            aria-label="Select budget cycle"
            value={selectedCycleKey}
            onChange={(event) => {
              setSelectedCycleKey(event.target.value);
              setSelectedDayIso(null);
            }}
            className="flex-1 sm:flex-none min-w-0 sm:min-w-[180px] min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 cursor-pointer"
          >
            {cycleOptions.map((cycle, index) => {
              const key = getBudgetCycleKey(cycle);
              return (
                <option
                  key={key}
                  value={key}
                  className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  {index === 0 ? `${cycle.label} (Current)` : cycle.label}
                </option>
              );
            })}
          </select>

          <button
            type="button"
            disabled={!canGoNewer}
            onClick={() => handleSelectCycleByIndex(selectedCycleIndex - 1)}
            aria-label="Next budget cycle"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-teal-600 dark:hover:border-teal-400 disabled:opacity-40 disabled:cursor-not-allowed transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {(isCurrentCycle ? currentCycleError : loadError) && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertCircle className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-xs font-medium text-rose-800 dark:text-rose-200">
              {isCurrentCycle ? currentCycleError : loadError}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (isCurrentCycle) {
                onRetryCurrentCycle?.();
              } else {
                setLoadError(null);
                setRetryTick((t) => t + 1);
              }
            }}
            className="min-h-[44px] px-3 inline-flex items-center gap-1.5 rounded-xl border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-900 text-xs font-semibold text-rose-800 dark:text-rose-200 hover:bg-rose-50 dark:hover:bg-rose-950/50 whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* Total spent & cycle overview */}
      <section
        aria-label="Total spent in cycle"
        data-testid="summary-total-card"
        className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-3"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Total spent · {selectedCycle.label}
            </p>
            <p
              data-testid="summary-total-spent"
              className="mt-1 text-3xl sm:text-4xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-50"
            >
              {formatInr(totalSpentPaise)}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {activeCycleExpenses.length}{' '}
              {activeCycleExpenses.length === 1 ? 'expense' : 'expenses'}
              <span aria-hidden="true"> · </span>
              {activeSpendDays} {activeSpendDays === 1 ? 'active day' : 'active days'}
              {activeSpendDays > 0 && (
                <>
                  <span aria-hidden="true"> · </span>
                  Avg {formatInr(Math.round(totalSpentPaise / activeSpendDays))}/active day
                </>
              )}
            </p>
          </div>

          {monthlyBudgetPaise > 0 && (
            <div className="text-left sm:text-right">
              <span
                className={`inline-flex items-center gap-1 text-xs font-semibold ${statusColorClass}`}
              >
                <StatusIcon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{budgetMetrics.statusLabel}</span>
              </span>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                {budgetMetrics.isOverBudget
                  ? `Over by ${formatInr(budgetMetrics.overByPaise)}`
                  : `${formatInr(budgetMetrics.remainingPaise)} left of ${formatInr(monthlyBudgetPaise)}`}
              </p>
            </div>
          )}
        </div>

        {monthlyBudgetPaise > 0 && (
          <div
            role="progressbar"
            aria-label="Selected cycle budget progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(budgetMetrics.progressPercent)}
            className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
          >
            <div
              className={`h-full rounded-full transition-all duration-200 ${barFillClass}`}
              style={{ width: `${Math.min(100, Math.max(0, budgetMetrics.progressPercent))}%` }}
            />
          </div>
        )}
      </section>

      {/* Optional category budget progress bars */}
      {categoryBudgetEval.rows.length > 0 && (
        <section
          aria-label="Category budgets"
          data-testid="summary-category-budgets"
          className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4"
        >
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Category budgets
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Optional limits per category (separate from your overall cycle budget)
              </p>
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
              {categoryBudgetEval.rows.length} set
            </span>
          </div>

          <ul className="space-y-3.5">
            {categoryBudgetEval.rows.map((row) => {
              const isOver = row.status === 'over';
              const isWarning = row.status === 'warning';
              const RowIcon = isOver
                ? AlertCircle
                : isWarning
                  ? AlertTriangle
                  : CheckCircle2;
              const rowFillClass = isOver
                ? 'bg-rose-600 dark:bg-rose-500'
                : isWarning
                  ? 'bg-amber-500 dark:bg-amber-400'
                  : 'bg-teal-700 dark:bg-teal-500';
              const rowToneClass = isOver
                ? 'text-rose-700 dark:text-rose-400'
                : isWarning
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-teal-700 dark:text-teal-400';

              return (
                <li key={row.category} className="space-y-1.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {row.category}
                    </span>
                    <span className="text-xs tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      <span className="font-semibold text-slate-900 dark:text-slate-50">
                        {formatInr(row.spentPaise)}
                      </span>{' '}
                      / {formatInr(row.limitPaise)}
                    </span>
                  </div>

                  <div
                    role="progressbar"
                    aria-label={`${row.category} budget progress`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.min(100, row.percentUsed)}
                    aria-valuetext={`${row.category}: ${row.statusLabel}`}
                    className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
                  >
                    <div
                      className={`h-full rounded-full transition-all duration-200 ${rowFillClass}`}
                      style={{
                        width: `${Math.min(100, Math.max(row.spentPaise > 0 ? 3 : 0, row.progressPercent))}%`,
                      }}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className={`inline-flex items-center gap-1 font-semibold ${rowToneClass}`}>
                      <RowIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{row.statusLabel}</span>
                    </span>
                    {!isOver && (
                      <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                        {formatInr(row.remainingPaise)} left
                      </span>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {isLoading && activeCycleExpenses.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 flex items-center justify-center gap-2.5 text-sm text-slate-600 dark:text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin text-teal-700 dark:text-teal-400" aria-hidden="true" />
          <span>Loading {selectedCycle.label}…</span>
        </div>
      ) : activeCycleExpenses.length === 0 ? (
        <div
          data-testid="summary-empty-state"
          className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-6 py-12 text-center space-y-2.5"
        >
          <div className="w-11 h-11 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center mx-auto">
            <PieChart className="w-5 h-5" aria-hidden="true" />
          </div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            No expenses in {selectedCycle.label}
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400 max-w-xs mx-auto">
            Once you log expenses in this cycle, your category breakdown, daily chart, and top items will appear here.
          </p>
        </div>
      ) : (
        <>
          {/* Cycle comparison: selected cycle vs previous cycle */}
          <section
            aria-label="Comparison with previous cycle"
            data-testid="summary-cycle-comparison"
            className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-2.5">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  vs {previousCycle.label}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {cycleComparison.hasPreviousData
                    ? `Previous cycle total: ${formatInr(cycleComparison.previousTotalPaise)}`
                    : `Comparing ${selectedCycle.label} with ${previousCycle.label}`}
                </p>
              </div>

              {loadingPreviousCycle ? (
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  <span>Loading previous…</span>
                </span>
              ) : cycleComparison.hasPreviousData ? (
                <span
                  data-testid="summary-comparison-total-delta"
                  className={`inline-flex items-center gap-1 text-xs font-semibold tabular-nums whitespace-nowrap ${
                    cycleComparison.totalDirection === 'up'
                      ? 'text-rose-700 dark:text-rose-400'
                      : cycleComparison.totalDirection === 'down'
                        ? 'text-teal-700 dark:text-teal-400'
                        : 'text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {cycleComparison.totalDirection === 'up' ? (
                    <ArrowUpRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  ) : cycleComparison.totalDirection === 'down' ? (
                    <ArrowDownRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <Minus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {formatSignedDelta(cycleComparison.totalDeltaPaise)} (
                    {formatSignedPercent(cycleComparison.totalPercentChange)})
                  </span>
                </span>
              ) : null}
            </div>

            {loadingPreviousCycle ? null : previousCycleError ? (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-2 text-xs text-rose-700 dark:text-rose-400"
              >
                <span>Could not load {previousCycle.label} for comparison.</span>
                <button
                  type="button"
                  onClick={() => {
                    setPreviousCycleError(null);
                    setRetryTick((t) => t + 1);
                  }}
                  className="min-h-[44px] px-3 inline-flex items-center gap-1.5 rounded-xl border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-900 text-xs font-semibold text-rose-800 dark:text-rose-200 whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Retry</span>
                </button>
              </div>
            ) : !cycleComparison.hasPreviousData ? (
              <p
                data-testid="summary-comparison-empty"
                className="text-xs text-slate-600 dark:text-slate-400"
              >
                No expenses in {previousCycle.label} yet to compare against.
              </p>
            ) : (
              <>
                {cycleComparison.biggestChanges.length > 0 && (
                  <p
                    data-testid="summary-biggest-changes"
                    className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 px-3 py-2 text-xs text-slate-700 dark:text-slate-300 leading-relaxed"
                  >
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      Biggest changes:{' '}
                    </span>
                    {cycleComparison.biggestChanges
                      .map(
                        (row) =>
                          `${row.category} ${formatSignedDelta(row.deltaPaise)} (${formatSignedPercent(row.percentChange)})`
                      )
                      .join(' · ')}
                  </p>
                )}

                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {cycleComparison.categories.map((row) => {
                    const deltaTone =
                      row.direction === 'up'
                        ? 'text-rose-700 dark:text-rose-400'
                        : row.direction === 'down'
                          ? 'text-teal-700 dark:text-teal-400'
                          : 'text-slate-500 dark:text-slate-400';

                    return (
                      <li
                        key={row.category}
                        className="py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            {row.category}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {formatInr(row.currentPaise)} vs {formatInr(row.previousPaise)}
                          </p>
                        </div>

                        <span
                          className={`inline-flex items-center gap-1 text-xs font-semibold tabular-nums whitespace-nowrap shrink-0 ${deltaTone}`}
                        >
                          {row.direction === 'up' ? (
                            <ArrowUpRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          ) : row.direction === 'down' ? (
                            <ArrowDownRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          ) : (
                            <Minus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          )}
                          <span>
                            {formatSignedDelta(row.deltaPaise)} ({formatSignedPercent(row.percentChange)})
                          </span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </section>

          {/* Category breakdown + Daily spending chart */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Category breakdown (sorted horizontal bars) */}
            <section
              aria-label="Spending by category"
              data-testid="summary-category-breakdown"
              className="lg:col-span-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4"
            >
              <div className="flex items-baseline justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Category breakdown
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                  {categoryRows.length} {categoryRows.length === 1 ? 'category' : 'categories'} · 100%
                </span>
              </div>

              <ul className="space-y-3">
                {categoryRows.map((row) => (
                  <li key={row.category} className="space-y-1.5">
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {row.category}
                      </span>
                      <span className="text-xs sm:text-sm tabular-nums text-slate-700 dark:text-slate-300 shrink-0 whitespace-nowrap">
                        <span className="font-semibold text-slate-900 dark:text-slate-50">
                          {formatInr(row.totalPaise)}
                        </span>
                        <span className="text-slate-500 dark:text-slate-400"> · {row.percent}%</span>
                      </span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-teal-700 dark:bg-teal-500"
                        style={{ width: `${Math.max(row.percent > 0 ? 3 : 0, row.percent)}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </section>

            {/* Daily spending bar chart */}
            <section
              aria-label="Daily spending chart"
              data-testid="summary-daily-chart"
              className="lg:col-span-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 flex flex-col justify-between gap-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Daily spending
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Tap any bar to inspect that day
                  </p>
                </div>

                {inspectedDay && (
                  <div className="text-right shrink-0">
                    <p className="text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-50">
                      {formatInr(inspectedDay.totalPaise)}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                      {inspectedDay.shortLabel}
                      {inspectedDay.count > 0
                        ? ` · ${inspectedDay.count} ${inspectedDay.count === 1 ? 'item' : 'items'}`
                        : ''}
                    </p>
                  </div>
                )}
              </div>

              {/* Responsive zero-scroll CSS bar chart */}
              <div className="space-y-2">
                <div className="h-44 pt-3 flex items-end gap-[2px] sm:gap-1 border-b border-slate-200 dark:border-slate-800">
                  {dailyPoints.map((pt) => {
                    const heightPct =
                      maxDailyPaise > 0 && pt.totalPaise > 0
                        ? Math.max(6, Math.round((pt.totalPaise / maxDailyPaise) * 100))
                        : 0;
                    const isSelected = inspectedDay?.date === pt.date;

                    return (
                      <button
                        key={pt.date}
                        type="button"
                        onClick={() => setSelectedDayIso(pt.date)}
                        aria-label={`${pt.shortLabel}: ${formatInr(pt.totalPaise)}`}
                        aria-pressed={isSelected}
                        className="flex-1 min-w-0 h-full flex items-end justify-center group focus-visible:outline-2 focus-visible:outline-teal-600 rounded-t"
                      >
                        <span
                          className={`w-full rounded-t transition-colors ${
                            pt.totalPaise === 0
                              ? 'bg-slate-200/70 dark:bg-slate-800 h-[3px]'
                              : isSelected
                                ? 'bg-teal-800 dark:bg-teal-400'
                                : 'bg-teal-600/80 dark:bg-teal-500/75 group-hover:bg-teal-700 dark:group-hover:bg-teal-400'
                          }`}
                          style={pt.totalPaise > 0 ? { height: `${heightPct}%` } : undefined}
                        />
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  <span>{startLabel}</span>
                  <span>{midLabel}</span>
                  <span>{endLabel}</span>
                </div>
              </div>
            </section>
          </div>

          {/* Top 5 biggest expenses + Most frequent items */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <section
              aria-label="Top 5 biggest expenses"
              data-testid="summary-top-biggest"
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden"
            >
              <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-baseline justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Top 5 biggest expenses
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Tap to edit
                </span>
              </div>

              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {topBiggest.map((expense, index) => (
                  <li key={expense.id}>
                    <button
                      type="button"
                      onClick={() => onEditExpense(expense)}
                      aria-label={`Edit ${expense.item}, ${formatInr(expense.amountPaise)}`}
                      className="w-full min-h-[54px] px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-teal-600"
                    >
                      <div className="flex items-baseline gap-2.5 min-w-0 flex-1">
                        <span className="text-xs font-semibold tabular-nums text-slate-400 dark:text-slate-500 w-4 shrink-0">
                          {index + 1}.
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {expense.item}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {expense.category} · {formatDisplayDate(expense.date)}
                          </p>
                        </div>
                      </div>
                      <span className="text-sm font-bold tabular-nums text-slate-900 dark:text-slate-50 shrink-0">
                        {formatInr(expense.amountPaise)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>

            <section
              aria-label="Most frequent items"
              data-testid="summary-most-frequent"
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden"
            >
              <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-baseline justify-between gap-2">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Most frequent items
                </h2>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  Item · Count · Total
                </span>
              </div>

              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {mostFrequent.map((row) => (
                  <li
                    key={row.key}
                    className="min-h-[50px] px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {row.item}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {row.count} {row.count === 1 ? 'time' : 'times'}
                      </p>
                    </div>
                    <span className="text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-50 shrink-0">
                      {formatInr(row.totalPaise)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
