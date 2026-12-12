import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Info,
  Pencil,
  SlidersHorizontal,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type { BudgetCycleRange } from '../utils/dates';
import { formatInr } from '../utils/money';
import type { CombinedBudgetAndMoneyMetrics } from '../lib/moneyPots';
import type { SpendingPaceEstimate } from '../lib/spendingInsights';

interface BudgetCardProps {
  cycle: BudgetCycleRange;
  metrics: CombinedBudgetAndMoneyMetrics;
  spendingPace?: SpendingPaceEstimate | null;
  onOpenSettings: () => void;
  onOpenMoney: () => void;
  onOpenHowCalculated: () => void;
}

export function BudgetCard({
  cycle,
  metrics,
  spendingPace = null,
  onOpenSettings,
  onOpenMoney,
  onOpenHowCalculated,
}: BudgetCardProps) {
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
    hasPots,
    remainingBalancePaise,
    limitedByBalance,
    isShortfall,
    shortfallPaise,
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

  const isNegativeBalance = hasPots && remainingBalancePaise < 0;

  return (
    <section
      aria-label="Cycle budget overview"
      data-testid="today-budget-card"
      className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3"
    >
      {/* Top header row: cycle label + info icon + explicit text status */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex items-center gap-1.5">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-slate-700 dark:text-slate-300">Cycle budget</span>
              <span aria-hidden="true">·</span>
              <span className="truncate">{cycle.label}</span>
            </div>
            {monthlyBudgetPaise > 0 && !hasPots && (
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Budget {formatInr(monthlyBudgetPaise)}
              </p>
            )}
            {monthlyBudgetPaise > 0 && hasPots && (
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Spent {formatInr(spentCyclePaise)} · {daysLeft} {daysLeft === 1 ? 'day' : 'days'} left
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <span
            data-testid="budget-status-label"
            className={`inline-flex items-center gap-1 text-xs font-semibold whitespace-nowrap ${statusColorClass}`}
          >
            {statusTone !== 'neutral' && <StatusIcon className="w-3.5 h-3.5" aria-hidden="true" />}
            <span>{statusLabel}</span>
          </span>
          <button
            type="button"
            onClick={onOpenHowCalculated}
            aria-label="How this is calculated"
            title="How this is calculated"
            data-testid="how-calculated-button"
            className="min-h-[44px] min-w-[44px] -my-2.5 -mr-2 inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-teal-700 dark:text-slate-500 dark:hover:text-teal-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
          >
            <Info className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {monthlyBudgetPaise <= 0 ? (
        <div className="space-y-3 pt-0.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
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

          {hasPots && (
            <button
              type="button"
              onClick={onOpenMoney}
              data-testid="budget-remaining-balance-btn"
              className="w-full min-h-[48px] px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 hover:border-teal-600 dark:hover:border-teal-500 flex items-center justify-between gap-3 text-left transition-colors"
            >
              <div className="min-w-0">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Remaining balance · Calculated
                </p>
                <p
                  data-testid="budget-remaining-balance"
                  className={`mt-0.5 text-sm font-bold tabular-nums truncate ${
                    isNegativeBalance
                      ? 'text-rose-700 dark:text-rose-400'
                      : 'text-slate-900 dark:text-slate-50'
                  }`}
                >
                  {formatInr(remainingBalancePaise)}
                </p>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
            </button>
          )}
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

          {!hasPots ? (
            /* No pots set up yet: identical existing numbers (with "Remaining" renamed to "Budget left") */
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
                  {isOverBudget ? 'Over budget' : 'Budget left'}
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
                  <TrendingUp
                    className="w-3 h-3 text-slate-400 dark:text-slate-500 shrink-0"
                    aria-hidden="true"
                  />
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
          ) : (
            /* Pots active: 2x2 grid — Total budget, Budget left, Remaining balance, Safe to spend/day */
            <div className="grid grid-cols-2 gap-2.5 pt-0.5">
              {/* 1. Total budget (editable) */}
              <button
                type="button"
                onClick={onOpenSettings}
                aria-label={`Edit total budget, currently ${formatInr(monthlyBudgetPaise)}`}
                data-testid="budget-total-editable"
                className="min-w-0 min-h-[68px] p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 hover:border-teal-600/60 dark:hover:border-teal-500/60 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400 truncate">
                    Total budget
                  </span>
                  <Pencil
                    className="w-3 h-3 text-teal-700 dark:text-teal-400 shrink-0"
                    aria-hidden="true"
                  />
                </div>
                <p className="mt-0.5 text-sm font-bold tabular-nums text-slate-900 dark:text-slate-50 truncate">
                  {formatInr(monthlyBudgetPaise)}
                </p>
                <p className="mt-0.5 text-[10px] font-medium text-teal-700 dark:text-teal-400 truncate">
                  You set this
                </p>
              </button>

              {/* 2. Budget left (calculated) */}
              <div className="min-w-0 min-h-[68px] p-2.5 rounded-xl border border-slate-100 dark:border-slate-800/80 bg-slate-50/40 dark:bg-slate-950/30">
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-400 truncate">
                  {isOverBudget ? 'Over budget' : 'Budget left'}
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
                <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400 truncate">
                  Calculated
                </p>
              </div>

              {/* 3. Remaining balance (tappable -> Money screen, calculated) */}
              <button
                type="button"
                onClick={onOpenMoney}
                aria-label={`Open Money screen. Remaining balance is ${formatInr(remainingBalancePaise)}`}
                data-testid="budget-remaining-balance-btn"
                className={`min-w-0 min-h-[68px] p-2.5 rounded-xl border text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${
                  isNegativeBalance || isShortfall
                    ? 'border-rose-200 dark:border-rose-800/80 bg-rose-50/50 dark:bg-rose-950/30 hover:border-rose-400 dark:hover:border-rose-600'
                    : 'border-teal-200/80 dark:border-teal-800/80 bg-teal-50/40 dark:bg-teal-950/30 hover:border-teal-600 dark:hover:border-teal-400'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400 truncate">
                    Remaining balance
                  </span>
                  <ChevronRight
                    className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0"
                    aria-hidden="true"
                  />
                </div>
                <p
                  data-testid="budget-remaining-balance"
                  className={`mt-0.5 text-sm font-bold tabular-nums truncate ${
                    isNegativeBalance
                      ? 'text-rose-700 dark:text-rose-400'
                      : 'text-slate-900 dark:text-slate-50'
                  }`}
                >
                  {formatInr(remainingBalancePaise)}
                </p>
                <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400 truncate">
                  Calculated · Tap for pots
                </p>
              </button>

              {/* 4. Safe to spend / day (calculated) */}
              <div className="min-w-0 min-h-[68px] p-2.5 rounded-xl border border-slate-100 dark:border-slate-800/80 bg-slate-50/40 dark:bg-slate-950/30">
                <p className="text-[11px] font-medium text-slate-600 dark:text-slate-400 flex items-center gap-1">
                  <TrendingUp
                    className="w-3 h-3 text-slate-400 dark:text-slate-500 shrink-0"
                    aria-hidden="true"
                  />
                  <span className="truncate">Safe to spend / day</span>
                </p>
                <p
                  data-testid="budget-safe-per-day"
                  className={`mt-0.5 text-sm font-bold tabular-nums truncate ${
                    isOverBudget || isNegativeBalance
                      ? 'text-rose-700 dark:text-rose-400'
                      : limitedByBalance
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-teal-700 dark:text-teal-400'
                  }`}
                >
                  {isOverBudget
                    ? `Over by ${formatInr(overByPaise)}`
                    : `${formatInr(safePerDayPaise)} / day`}
                </p>
                <p
                  data-testid="budget-safe-caption"
                  className={`mt-0.5 text-[10px] truncate ${
                    limitedByBalance
                      ? 'font-semibold text-amber-700 dark:text-amber-400'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {limitedByBalance ? 'Limited by your balance' : 'Calculated'}
                </p>
              </div>
            </div>
          )}

          {/* Spending pace estimate (hidden in first 3 days of a cycle) */}
          {spendingPace?.visible && (
            <div
              data-testid="budget-spending-pace"
              className={`rounded-xl border px-3 py-2.5 space-y-1 ${
                spendingPace.status === 'over'
                  ? 'border-rose-200/90 dark:border-rose-800/70 bg-rose-50/50 dark:bg-rose-950/30'
                  : 'border-slate-200/90 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50'
              }`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                  At this pace: {formatInr(spendingPace.projectedTotalPaise)} by cycle end
                </p>
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                  <TrendingUp className="w-3 h-3" aria-hidden="true" />
                  <span>Estimate</span>
                </span>
              </div>
              <p
                className={`text-xs font-medium tabular-nums flex items-center gap-1.5 ${
                  spendingPace.status === 'over'
                    ? 'text-rose-700 dark:text-rose-400'
                    : 'text-teal-700 dark:text-teal-400'
                }`}
              >
                {spendingPace.status === 'over' ? (
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>
                  {spendingPace.status === 'over'
                    ? `About ${formatInr(spendingPace.deltaFromBudgetPaise)} over budget`
                    : spendingPace.status === 'under'
                      ? `About ${formatInr(Math.abs(spendingPace.deltaFromBudgetPaise))} under budget`
                      : 'Right on budget'}
                </span>
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                Based on {formatInr(spendingPace.typicalDailyPaise)}/day typical spend (last 14 days, excl. Rent &amp; Bills &amp; &gt;₹1,000).
              </p>
            </div>
          )}

          {/* Shortfall warning when Remaining balance < Budget left */}
          {isShortfall && shortfallPaise > 0 && (
            <div
              role="status"
              data-testid="budget-shortfall-warning"
              className="rounded-xl border border-amber-300 dark:border-amber-700/80 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 flex items-start gap-2 text-xs font-medium text-amber-950 dark:text-amber-100"
            >
              <AlertTriangle
                className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <span>
                Your balance is {formatInr(shortfallPaise)} less than your remaining budget
              </span>
            </div>
          )}

          {/* Subtle setup prompt when no pots exist yet */}
          {!hasPots && (
            <button
              type="button"
              onClick={onOpenMoney}
              data-testid="setup-money-cta"
              className="w-full min-h-[44px] px-3 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 hover:border-teal-600 dark:hover:border-teal-500 bg-slate-50/60 dark:bg-slate-950/40 flex items-center justify-between gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 hover:text-teal-800 dark:hover:text-teal-300 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
            >
              <span className="inline-flex items-center gap-2 min-w-0 truncate">
                <Wallet className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
                <span className="truncate">Track real account &amp; cash balance? Set up your money</span>
              </span>
              <ChevronRight className="w-3.5 h-3.5 shrink-0 text-slate-400" aria-hidden="true" />
            </button>
          )}
        </>
      )}
    </section>
  );
}
