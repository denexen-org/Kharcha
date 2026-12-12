import { useState } from 'react';
import { CalendarClock, Check, ClockAlert, Loader2, SkipForward } from 'lucide-react';
import type { EvaluatedRecurringBill } from '../lib/spendingInsights';
import { formatCompactDateLabel } from '../utils/dates';
import { formatInr } from '../utils/money';

interface DueRecurringCardProps {
  dueBills: EvaluatedRecurringBill[];
  todayDate: string;
  potNameById?: Map<string, string>;
  defaultPotId?: string | null;
  onAddBill: (evaluated: EvaluatedRecurringBill) => Promise<void>;
  onSkipBill: (evaluated: EvaluatedRecurringBill) => Promise<void>;
}

export function DueRecurringCard({
  dueBills,
  todayDate,
  potNameById,
  defaultPotId,
  onAddBill,
  onSkipBill,
}: DueRecurringCardProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (dueBills.length === 0) return null;

  const handleAction = async (
    evaluated: EvaluatedRecurringBill,
    kind: 'add' | 'skip'
  ) => {
    if (busyId) return;
    setError(null);
    setBusyId(evaluated.bill.id);
    try {
      if (kind === 'add') {
        await onAddBill(evaluated);
      } else {
        await onSkipBill(evaluated);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update recurring bill.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section
      aria-label="Due recurring bills"
      data-testid="today-due-recurring-card"
      className="rounded-2xl bg-white dark:bg-slate-900 border border-amber-300/80 dark:border-amber-700/70 overflow-hidden"
    >
      <div className="px-4 py-3 bg-amber-50/70 dark:bg-amber-950/35 border-b border-amber-200/80 dark:border-amber-800/60 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <CalendarClock
            className="w-4 h-4 text-amber-800 dark:text-amber-400 shrink-0"
            aria-hidden="true"
          />
          <h2 className="text-xs font-semibold uppercase tracking-wide text-amber-950 dark:text-amber-200 truncate">
            Due this cycle ({dueBills.length})
          </h2>
        </div>
        <span className="text-[11px] text-amber-900/80 dark:text-amber-300/80 shrink-0">
          Tap Add to log
        </span>
      </div>

      {error && (
        <p
          role="alert"
          className="px-4 py-2 text-xs font-medium text-rose-700 dark:text-rose-400 border-b border-slate-100 dark:border-slate-800"
        >
          {error}
        </p>
      )}

      <ul className="divide-y divide-slate-100 dark:divide-slate-800">
        {dueBills.map((item) => {
          const { bill, dueDate, isOverdue } = item;
          const isBusy = busyId === bill.id;
          const resolvedPotName =
            bill.potId && bill.potId !== defaultPotId
              ? potNameById?.get(bill.potId)
              : undefined;
          const dueLabel = isOverdue
            ? `Overdue · due ${formatCompactDateLabel(dueDate, todayDate)}`
            : 'Due today';

          return (
            <li
              key={bill.id}
              data-testid={`due-recurring-item-${bill.id}`}
              className="p-3.5 sm:p-4 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2.5">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {bill.name}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 truncate">
                    {bill.category}
                    {resolvedPotName ? ` · ${resolvedPotName}` : ''}
                  </p>
                </div>

                <span
                  className={`inline-flex items-center gap-1 text-[11px] font-semibold whitespace-nowrap shrink-0 ${
                    isOverdue
                      ? 'text-rose-700 dark:text-rose-400'
                      : 'text-amber-800 dark:text-amber-300'
                  }`}
                >
                  {isOverdue && <ClockAlert className="w-3.5 h-3.5" aria-hidden="true" />}
                  <span>{dueLabel}</span>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => void handleAction(item, 'add')}
                  data-testid={`due-recurring-add-${bill.id}`}
                  className="flex-1 min-w-[130px] min-h-[44px] px-3.5 inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 active:scale-[0.98] dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold whitespace-nowrap transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
                >
                  {isBusy ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Check className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span className="tabular-nums">Add {formatInr(bill.amountPaise)}</span>
                </button>

                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={() => void handleAction(item, 'skip')}
                  data-testid={`due-recurring-skip-${bill.id}`}
                  className="min-h-[44px] px-3.5 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:border-slate-400 dark:hover:border-slate-600 disabled:opacity-60 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
                >
                  <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Skip this month</span>
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
