import { AlertCircle, CheckCircle2, SlidersHorizontal, TrendingUp } from 'lucide-react';
import type { BudgetCycleRange } from '../utils/dates';
import { formatInr } from '../utils/money';
import type { BudgetMetrics } from '../lib/summary';

interface BudgetCardProps {
  cycle: BudgetCycleRange;
  metrics: BudgetMetrics;
  onOpenSettings: () => void;
}

export function BudgetCard({ cycle, metrics, onOpenSettings }: BudgetCardProps) {
  const {
    monthlyBudgetPaise,
    spentCyclePaise,
    remainingPaise,
    isOverBudget,
    overByPaise,
    daysLeft,
    safePerDayPaise,
    progressPercent,
    statusTone,
    statusLabel,
  } = metrics;

  const statusColorClass =
    statusTone === 'over'
      ? 'text-rose-700 dark:text-rose-400'
      : statusTone === 'warning'
        ? 'text-amber-700 dark:text-amber-400'
        : statusTone === 'ok'
          ? 'text-teal-700 dark:text-teal-400'
          : 'text-slate-600 dark:text-slate-400';

  const barFillClass =
    statusTone === 'over'
      ? 'bg-rose-600 dark:bg-rose-500'
      : statusTone === 'warning'
        ? 'bg-amber-500 dark:bg-amber-400'
        : 'bg-teal-700 dark:bg-teal-500';

  const StatusIcon =
    statusTone === 'over' || statusTone === 'warning' ? AlertCircle : CheckCircle2;

  return (
    <section
      aria-label="Cycle budget overview"
      data-testid="today-budget-card"
      className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3"
    >
      {/* Top header row: cycle label + explicit text status (never colour alone) */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-slate-700 dark:text-slate-300">Cycle budget</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{cycle.label}</span>
          </div>
          {monthlyBudgetPaise > 0 && (
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              Budget {formatInr(monthlyBudgetPaise)}
            </p>
          )}
        </div>

        <span
          data-testid="budget-status-label"
          className={`inline-flex items-center gap-1 text-xs font-semibold shrink-0 whitespace-nowrap ${statusColorClass}`}
        >
          {statusTone !== 'neutral' && <StatusIcon className="w-3.5 h-3.5" aria-hidden="true" />}
          <span>{statusLabel}</span>
        </span>
      </div>

      {monthlyBudgetPaise <= 0 ? (
        <div className="pt-0.5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Spent {formatInr(spentCyclePaise)} this cycle. Set a monthly budget to see your safe daily limit.
          </p>
          <button
            type="button"
            onClick={onOpenSettings}
            className="min-h-[44px] px-3.5 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:border-teal-600 dark:hover:border-teal-400 whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Set budget</span>
          </button>
        </div>
      ) : (
        <>
          {/* Progress bar */}
          <div
            role="progressbar"
            aria-label="Cycle budget used"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progressPercent)}
            aria-valuetext={`${statusLabel}, spent ${formatInr(spentCyclePaise)} of ${formatInr(monthlyBudgetPaise)}`}
            className="h-2 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"
          >
            <div
              className={`h-full rounded-full transition-all duration-200 ${barFillClass}`}
              style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
            />
          </div>

          {/* Compact 2x2 metrics grid: fits cleanly at 360px with zero overflow */}
          <div className="grid grid-cols-2 gap-x-3 gap-y-2.5 pt-0.5">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Spent this cycle
              </p>
              <p
                data-testid="budget-spent-cycle"
                className="mt-0.5 text-sm font-bold tabular-nums text-slate-900 dark:text-slate-50 truncate"
              >
                {formatInr(spentCyclePaise)}
              </p>
            </div>

            <div className="min-w-0">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {isOverBudget ? 'Over budget' : 'Remaining'}
              </p>
              <p
                data-testid="budget-remaining"
                className={`mt-0.5 text-sm font-bold tabular-nums truncate ${
                  isOverBudget
                    ? 'text-rose-700 dark:text-rose-400'
                    : 'text-slate-900 dark:text-slate-50'
                }`}
              >
                {isOverBudget ? `Over by ${formatInr(overByPaise)}` : formatInr(remainingPaise)}
              </p>
            </div>

            <div className="min-w-0">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Days left
              </p>
              <p
                data-testid="budget-days-left"
                className="mt-0.5 text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100"
              >
                {daysLeft} {daysLeft === 1 ? 'day' : 'days'}
              </p>
            </div>

            <div className="min-w-0">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <TrendingUp className="w-3 h-3 text-slate-400 dark:text-slate-500 shrink-0" aria-hidden="true" />
                <span className="truncate">Safe to spend / day</span>
              </p>
              <p
                data-testid="budget-safe-per-day"
                className={`mt-0.5 text-sm font-bold tabular-nums truncate ${
                  isOverBudget
                    ? 'text-rose-700 dark:text-rose-400'
                    : 'text-teal-700 dark:text-teal-400'
                }`}
              >
                {isOverBudget
                  ? `Over by ${formatInr(overByPaise)}`
                  : `${formatInr(safePerDayPaise)} / day`}
              </p>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
