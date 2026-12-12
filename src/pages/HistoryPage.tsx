import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Clock,
  Loader2,
  Repeat2,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { type Expense, type ExpenseCategory } from '../types/models';
import {
  buildRecentBudgetCycles,
  formatDisplayDate,
  getBudgetCycleKey,
  type BudgetCycleRange,
} from '../utils/dates';
import { formatInr } from '../utils/money';
import {
  EMPTY_HISTORY_FILTERS,
  filterExpenses,
  groupExpensesByDate,
  hasActiveHistoryFilters,
  sumExpensesPaise,
  type HistoryFilters,
} from '../lib/historyFilters';
import { fetchExpensesForRange } from '../firebase/expenses';
import { getFriendlyFirestoreMessage } from '../firebase/errors';
import { keepInputVisibleOnMobile } from '../lib/validation';

interface HistoryPageProps {
  uid: string;
  currentCycle: BudgetCycleRange;
  currentCycleExpenses: Expense[];
  loadingCurrentCycle: boolean;
  currentCycleError?: string | null;
  onRetryCurrentCycle?: () => void;
  cacheVersion?: number;
  availableCategories: ExpenseCategory[];
  applyOptimisticForRange: (base: Expense[], cycle: BudgetCycleRange) => Expense[];
  onEditExpense: (expense: Expense) => void;
  onRepeatDay: (sourceDate: string, expenses: Expense[]) => void;
}

export function HistoryPage({
  uid,
  currentCycle,
  currentCycleExpenses,
  loadingCurrentCycle,
  currentCycleError = null,
  onRetryCurrentCycle,
  cacheVersion = 0,
  availableCategories,
  applyOptimisticForRange,
  onEditExpense,
  onRepeatDay,
}: HistoryPageProps) {
  const cycleOptions = useMemo(() => buildRecentBudgetCycles(currentCycle, 18), [currentCycle]);
  const currentCycleKey = getBudgetCycleKey(currentCycle);

  const [selectedCycleKey, setSelectedCycleKey] = useState<string>(currentCycleKey);
  const [olderCache, setOlderCache] = useState<Record<string, Expense[]>>({});
  const [loadingSelectedOlder, setLoadingSelectedOlder] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const [filters, setFilters] = useState<HistoryFilters>(EMPTY_HISTORY_FILTERS);
  const [showFiltersMobile, setShowFiltersMobile] = useState(false);

  // Reset selected cycle if active cycle changes (e.g. account switch or cycleStartDay change)
  useEffect(() => {
    setSelectedCycleKey(currentCycleKey);
    setOlderCache({});
  }, [uid, currentCycleKey]);

  useEffect(() => {
    if (cacheVersion > 0) {
      setOlderCache({});
    }
  }, [cacheVersion]);

  const selectedCycleIndex = Math.max(
    0,
    cycleOptions.findIndex((cycle) => getBudgetCycleKey(cycle) === selectedCycleKey)
  );
  const selectedCycle = cycleOptions[selectedCycleIndex] ?? currentCycle;
  const isCurrentCycle = getBudgetCycleKey(selectedCycle) === currentCycleKey;

  // Lazy-load older months ONLY when selected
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

  const activeCycleExpenses = useMemo(() => {
    if (isCurrentCycle) {
      return currentCycleExpenses;
    }
    const rawOlder = olderCache[getBudgetCycleKey(selectedCycle)] ?? [];
    return applyOptimisticForRange(rawOlder, selectedCycle);
  }, [isCurrentCycle, currentCycleExpenses, olderCache, selectedCycle, applyOptimisticForRange]);

  const filterCategoryOptions = useMemo(() => {
    const seen = new Set<string>(availableCategories);
    const merged = [...availableCategories];
    for (const item of activeCycleExpenses) {
      if (item.category && !seen.has(item.category)) {
        seen.add(item.category);
        merged.push(item.category);
      }
    }
    return merged;
  }, [availableCategories, activeCycleExpenses]);

  const filteredExpenses = useMemo(
    () => filterExpenses(activeCycleExpenses, filters),
    [activeCycleExpenses, filters]
  );

  const groupedDays = useMemo(() => groupExpensesByDate(filteredExpenses), [filteredExpenses]);
  const resultsTotalPaise = useMemo(() => sumExpensesPaise(filteredExpenses), [filteredExpenses]);
  const filtersActive = hasActiveHistoryFilters(filters);

  const activeExtraFilterCount =
    (filters.category !== 'all' ? 1 : 0) +
    (filters.startDate ? 1 : 0) +
    (filters.endDate ? 1 : 0) +
    (filters.minAmountRupees.trim() ? 1 : 0) +
    (filters.maxAmountRupees.trim() ? 1 : 0);

  const isLoading = isCurrentCycle ? loadingCurrentCycle : loadingSelectedOlder;
  const canGoOlder = selectedCycleIndex < cycleOptions.length - 1;
  const canGoNewer = selectedCycleIndex > 0;

  const handleSelectCycleByIndex = (nextIndex: number) => {
    const target = cycleOptions[nextIndex];
    if (!target) return;
    setSelectedCycleKey(getBudgetCycleKey(target));
  };

  const handleClearFilters = () => {
    setFilters(EMPTY_HISTORY_FILTERS);
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Header + Month Picker */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            History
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
            aria-label="Previous month"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-teal-600 dark:hover:border-teal-400 disabled:opacity-40 disabled:cursor-not-allowed transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
          </button>

          <select
            aria-label="Select month"
            value={selectedCycleKey}
            onChange={(event) => setSelectedCycleKey(event.target.value)}
            className="flex-1 sm:flex-none min-w-[165px] min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-semibold text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 cursor-pointer"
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
            aria-label="Next month"
            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-teal-600 dark:hover:border-teal-400 disabled:opacity-40 disabled:cursor-not-allowed transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
          >
            <ChevronRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Search & Filters Card */}
      <section
        aria-label="Search and filter expenses"
        className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 space-y-3"
      >
        <div className="flex items-stretch gap-2">
          <div className="relative flex-1 min-w-0">
            <Search
              className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="history-search" className="sr-only">
              Search expenses by item
            </label>
            <input
              id="history-search"
              type="search"
              value={filters.searchText}
              onFocus={(event) => keepInputVisibleOnMobile(event.currentTarget)}
              onChange={(event) =>
                setFilters((prev) => ({ ...prev, searchText: event.target.value }))
              }
              placeholder="Search items (e.g. milk)..."
              className="w-full min-h-[44px] pl-10 pr-9 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm sm:text-base text-slate-900 dark:text-slate-50 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 focus:ring-2 focus:ring-teal-600/20"
            />
            {filters.searchText && (
              <button
                type="button"
                onClick={() => setFilters((prev) => ({ ...prev, searchText: '' }))}
                aria-label="Clear search text"
                className="min-h-[44px] min-w-[36px] absolute right-0 top-1/2 -translate-y-1/2 inline-flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowFiltersMobile((prev) => !prev)}
            aria-expanded={showFiltersMobile}
            className={`sm:hidden min-h-[44px] px-3 inline-flex items-center justify-center gap-1.5 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
              showFiltersMobile || activeExtraFilterCount > 0
                ? 'border-teal-600 dark:border-teal-400 bg-teal-50/70 dark:bg-teal-950/40 text-teal-800 dark:text-teal-300'
                : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200'
            }`}
          >
            <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
            <span>Filters{activeExtraFilterCount > 0 ? ` (${activeExtraFilterCount})` : ''}</span>
          </button>
        </div>

        {/* Filter controls (always visible on sm+, toggleable on narrow mobile) */}
        <div className={`${showFiltersMobile ? 'grid' : 'hidden sm:grid'} grid-cols-2 sm:grid-cols-5 gap-2.5`}>
          <div className="col-span-2 sm:col-span-1 space-y-1">
            <label
              htmlFor="history-category-filter"
              className="block text-[11px] font-medium text-slate-500 dark:text-slate-400"
            >
              Category
            </label>
            <select
              id="history-category-filter"
              value={filters.category}
              onChange={(event) =>
                setFilters((prev) => ({
                  ...prev,
                  category: event.target.value as ExpenseCategory | 'all',
                }))
              }
              className="w-full min-h-[44px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 cursor-pointer"
            >
              <option value="all" className="bg-white dark:bg-slate-900">
                All categories
              </option>
              {filterCategoryOptions.map((category) => (
                <option
                  key={category}
                  value={category}
                  className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  {category}
                </option>
              ))}
            </select>
          </div>

          <div className="min-w-0 space-y-1">
            <label
              htmlFor="history-date-from"
              className="block text-[11px] font-medium text-slate-500 dark:text-slate-400"
            >
              From date
            </label>
            <input
              id="history-date-from"
              type="date"
              value={filters.startDate}
              onChange={(event) =>
                setFilters((prev) => ({ ...prev, startDate: event.target.value }))
              }
              className="w-full min-w-0 min-h-[44px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
            />
          </div>

          <div className="min-w-0 space-y-1">
            <label
              htmlFor="history-date-to"
              className="block text-[11px] font-medium text-slate-500 dark:text-slate-400"
            >
              To date
            </label>
            <input
              id="history-date-to"
              type="date"
              value={filters.endDate}
              onChange={(event) =>
                setFilters((prev) => ({ ...prev, endDate: event.target.value }))
              }
              className="w-full min-w-0 min-h-[44px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs sm:text-sm tabular-nums text-slate-900 dark:text-slate-100 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
            />
          </div>

          <div className="min-w-0 space-y-1">
            <label
              htmlFor="history-min-amount"
              className="block text-[11px] font-medium text-slate-500 dark:text-slate-400"
            >
              Min ₹
            </label>
            <input
              id="history-min-amount"
              type="number"
              inputMode="decimal"
              min="0"
              placeholder="0"
              value={filters.minAmountRupees}
              onChange={(event) =>
                setFilters((prev) => ({ ...prev, minAmountRupees: event.target.value }))
              }
              className="w-full min-w-0 min-h-[44px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
            />
          </div>

          <div className="min-w-0 space-y-1">
            <label
              htmlFor="history-max-amount"
              className="block text-[11px] font-medium text-slate-500 dark:text-slate-400"
            >
              Max ₹
            </label>
            <input
              id="history-max-amount"
              type="number"
              inputMode="decimal"
              min="0"
              placeholder="Any"
              value={filters.maxAmountRupees}
              onChange={(event) =>
                setFilters((prev) => ({ ...prev, maxAmountRupees: event.target.value }))
              }
              className="w-full min-w-0 min-h-[44px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
            />
          </div>
        </div>

        {/* Total of results + Clear filters */}
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <p
            data-testid="history-results-total"
            className="text-sm text-slate-700 dark:text-slate-300"
          >
            Total of results:{' '}
            <span className="font-bold tabular-nums text-slate-900 dark:text-slate-50">
              {formatInr(resultsTotalPaise)}
            </span>
            <span className="ml-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              ({filteredExpenses.length} {filteredExpenses.length === 1 ? 'entry' : 'entries'})
            </span>
          </p>

          <button
            type="button"
            onClick={handleClearFilters}
            disabled={!filtersActive}
            className="min-h-[44px] px-3 -my-1.5 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline disabled:text-slate-400 dark:disabled:text-slate-600 disabled:no-underline disabled:cursor-not-allowed whitespace-nowrap"
          >
            Clear filters
          </button>
        </div>
      </section>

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

      {/* Results list grouped by date */}
      {isLoading && activeCycleExpenses.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-8 flex items-center justify-center gap-2.5 text-sm text-slate-600 dark:text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin text-teal-700 dark:text-teal-400" aria-hidden="true" />
          <span>Loading {selectedCycle.label}…</span>
        </div>
      ) : groupedDays.length === 0 ? (
        <div
          data-testid="history-empty-state"
          className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-6 py-12 text-center space-y-3"
        >
          <div className="w-11 h-11 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center mx-auto">
            <Clock className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {filtersActive ? 'No matching expenses' : `No expenses in ${selectedCycle.label}`}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-xs mx-auto">
              {filtersActive
                ? 'Try a different search term or adjust your filters.'
                : 'Expenses logged in this cycle will appear here grouped by date.'}
            </p>
          </div>
          {filtersActive && (
            <button
              type="button"
              onClick={handleClearFilters}
              className="min-h-[44px] px-4 inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-semibold text-teal-700 dark:text-teal-400 hover:border-teal-600 dark:hover:border-teal-400"
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3.5">
          {groupedDays.map((day) => (
            <section
              key={day.date}
              aria-label={`Expenses on ${formatDisplayDate(day.date)}`}
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden"
            >
              <div className="px-4 py-1.5 bg-slate-50/80 dark:bg-slate-950/60 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <h2 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {formatDisplayDate(day.date)}
                </h2>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    data-testid={`history-repeat-day-${day.date}`}
                    onClick={() => onRepeatDay(day.date, day.items)}
                    aria-label={`Repeat expenses from ${formatDisplayDate(day.date)}`}
                    className="min-h-[44px] px-2.5 inline-flex items-center gap-1 rounded-xl text-xs font-semibold text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/50 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
                  >
                    <Repeat2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Repeat</span>
                  </button>
                  <span className="text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {formatInr(day.totalPaise)}
                  </span>
                </div>
              </div>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {day.items.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => onEditExpense(item)}
                      aria-label={`Edit ${item.item}, ${formatInr(item.amountPaise)}`}
                      className="w-full min-h-[58px] px-4 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-teal-600"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-[15px] font-medium text-slate-900 dark:text-slate-100 truncate">
                          {item.item}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                          {item.category}
                          {item.amountNote ? ` · ${item.amountNote}` : ''}
                        </p>
                      </div>
                      <span className="text-[15px] font-semibold tabular-nums text-slate-900 dark:text-slate-50 shrink-0">
                        {formatInr(item.amountPaise)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
