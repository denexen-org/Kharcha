import { AlertCircle, AlertTriangle } from 'lucide-react';
import type { CategoryBudgetStatus } from '../lib/spendingInsights';

interface CategoryBudgetChipsProps {
  alertChips: CategoryBudgetStatus[];
  onOpenSummary: () => void;
}

/**
 * Displays compact category limit alerts on Today once any category reaches 80% or 100%+.
 * Uses both explicit text and distinct icons (never color alone).
 */
export function CategoryBudgetChips({
  alertChips,
  onOpenSummary,
}: CategoryBudgetChipsProps) {
  if (alertChips.length === 0) return null;

  return (
    <div
      aria-label="Category budget alerts"
      data-testid="today-category-budget-chips"
      className="flex flex-wrap items-center gap-2"
    >
      {alertChips.map((row) => {
        const isOver = row.status === 'over';
        const Icon = isOver ? AlertCircle : AlertTriangle;
        const statusText = isOver
          ? row.overByPaise > 0
            ? `${row.percentUsed}% · Over`
            : '100% · Limit'
          : `${row.percentUsed}% · Near limit`;

        return (
          <button
            key={row.category}
            type="button"
            onClick={onOpenSummary}
            aria-label={`${row.category} budget alert: ${statusText}. Open Summary`}
            className={`min-h-[36px] px-3 py-1.5 rounded-xl border inline-flex items-center gap-1.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${
              isOver
                ? 'border-rose-300 dark:border-rose-700/80 bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-200 hover:border-rose-400 dark:hover:border-rose-600'
                : 'border-amber-300 dark:border-amber-700/80 bg-amber-50 dark:bg-amber-950/40 text-amber-950 dark:text-amber-200 hover:border-amber-400 dark:hover:border-amber-600'
            }`}
          >
            <Icon
              className={`w-3.5 h-3.5 shrink-0 ${
                isOver
                  ? 'text-rose-700 dark:text-rose-400'
                  : 'text-amber-700 dark:text-amber-400'
              }`}
              aria-hidden="true"
            />
            <span className="truncate max-w-[140px]">{row.category}</span>
            <span aria-hidden="true" className="opacity-60">
              ·
            </span>
            <span className="tabular-nums whitespace-nowrap">{statusText}</span>
          </button>
        );
      })}
    </div>
  );
}
