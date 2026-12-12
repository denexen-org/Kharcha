import { ReceiptText, Repeat2, Trash2 } from 'lucide-react';
import type { Expense } from '../types/models';
import { formatCompactDateLabel } from '../utils/dates';
import { formatInr } from '../utils/money';

interface ExpenseListProps {
  expenses: Expense[];
  selectedDate: string;
  todayDate: string;
  potNameById?: Map<string, string>;
  defaultPotId?: string | null;
  onEditExpense: (expense: Expense) => void;
  onDeleteExpense: (expense: Expense) => void;
  onRepeatDay?: (sourceDate: string, expenses: Expense[]) => void;
  onResetToToday: () => void;
}

export function ExpenseList({
  expenses,
  selectedDate,
  todayDate,
  potNameById,
  defaultPotId,
  onEditExpense,
  onDeleteExpense,
  onRepeatDay,
  onResetToToday,
}: ExpenseListProps) {
  const isToday = selectedDate === todayDate;
  const headingLabel = isToday
    ? "Today's expenses"
    : `Expenses for ${formatCompactDateLabel(selectedDate, todayDate)}`;

  return (
    <section aria-label={headingLabel} className="space-y-3">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-300">
          {headingLabel}
        </h2>
        <div className="flex items-center gap-1.5 shrink-0">
          {expenses.length > 0 && onRepeatDay && (
            <button
              type="button"
              data-testid="today-repeat-day-button"
              onClick={() => onRepeatDay(selectedDate, expenses)}
              aria-label={`Repeat ${headingLabel}`}
              className="min-h-[44px] px-2.5 inline-flex items-center gap-1.5 rounded-xl text-xs font-semibold text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/50 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
            >
              <Repeat2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Repeat</span>
            </button>
          )}
          {!isToday && (
            <button
              type="button"
              onClick={onResetToToday}
              className="min-h-[44px] px-2.5 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
            >
              Back to today
            </button>
          )}
        </div>
      </div>

      {expenses.length === 0 ? (
        <div
          data-testid="empty-expenses-state"
          className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-5 py-8 sm:py-12 text-center"
        >
          <div className="w-11 h-11 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 flex items-center justify-center mx-auto">
            <ReceiptText className="w-5 h-5" aria-hidden="true" />
          </div>
          <h3 className="mt-3 text-base font-semibold text-slate-900 dark:text-slate-100">
            No expenses logged yet
          </h3>
          <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-xs mx-auto leading-relaxed">
            Type something like &ldquo;milk 10&rdquo; above or tap a quick-add item to record your first entry.
          </p>
        </div>
      ) : (
        <ul
          data-testid="expense-list"
          className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden"
        >
          {expenses.map((expense) => (
            <li
              key={expense.id}
              className="flex items-center justify-between gap-2 pr-2 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
            >
              <button
                type="button"
                onClick={() => onEditExpense(expense)}
                aria-label={`Edit ${expense.item}, ${formatInr(expense.amountPaise)}`}
                className="flex-1 min-w-0 min-h-[60px] px-4 py-2.5 flex items-center justify-between gap-3 text-left focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-teal-600"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-medium text-slate-900 dark:text-slate-100 truncate">
                    {expense.item}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 min-w-0 truncate">
                    <span className="shrink-0">{expense.category}</span>
                    {expense.potId &&
                      expense.potId !== defaultPotId &&
                      potNameById?.get(expense.potId) && (
                        <>
                          <span aria-hidden="true" className="shrink-0">·</span>
                          <span className="shrink-0 font-medium text-teal-700 dark:text-teal-400">
                            {potNameById.get(expense.potId)}
                          </span>
                        </>
                      )}
                    {expense.amountNote && (
                      <>
                        <span aria-hidden="true" className="shrink-0">·</span>
                        <span className="tabular-nums shrink-0">{expense.amountNote}</span>
                      </>
                    )}
                    {expense.note && (
                      <>
                        <span aria-hidden="true" className="shrink-0">·</span>
                        <span className="truncate">{expense.note}</span>
                      </>
                    )}
                  </p>
                </div>

                <span className="text-[15px] font-semibold tabular-nums text-slate-900 dark:text-slate-50 shrink-0">
                  {formatInr(expense.amountPaise)}
                </span>
              </button>

              <button
                type="button"
                onClick={() => onDeleteExpense(expense)}
                aria-label={`Delete ${expense.item}`}
                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600 dark:text-slate-500 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
