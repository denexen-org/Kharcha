import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { AlertTriangle, Check, Repeat2, X } from 'lucide-react';
import type { Expense } from '../types/models';
import { formatDisplayDate } from '../utils/dates';
import { formatInr } from '../utils/money';
import {
  isDateMoreThanOneDayInFuture,
  isValidIsoDate,
  keepInputVisibleOnMobile,
} from '../lib/validation';

interface RepeatDayModalProps {
  sourceDate: string;
  expenses: Expense[];
  todayDate: string;
  potNameById?: Map<string, string>;
  defaultPotId?: string | null;
  onConfirmRepeat: (targetDate: string, selectedExpenses: Expense[]) => Promise<void>;
  onClose: () => void;
}

export function RepeatDayModal({
  sourceDate,
  expenses,
  todayDate,
  potNameById,
  defaultPotId,
  onConfirmRepeat,
  onClose,
}: RepeatDayModalProps) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    () => new Set(expenses.map((expense) => expense.id))
  );
  const [targetDate, setTargetDate] = useState<string>(todayDate);
  const [dateError, setDateError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, submitting]);

  const selectedExpenses = useMemo(
    () => expenses.filter((expense) => selectedIds.has(expense.id)),
    [expenses, selectedIds]
  );

  const selectedTotalPaise = useMemo(
    () => selectedExpenses.reduce((sum, expense) => sum + expense.amountPaise, 0),
    [selectedExpenses]
  );

  const allSelected = expenses.length > 0 && selectedIds.size === expenses.length;
  const isFutureDateWarning = isDateMoreThanOneDayInFuture(targetDate, todayDate);

  const toggleItem = (expenseId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(expenseId)) {
        next.delete(expenseId);
      } else {
        next.add(expenseId);
      }
      return next;
    });
    if (submitError) setSubmitError(null);
  };

  const handleToggleAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(expenses.map((expense) => expense.id)));
    }
    if (submitError) setSubmitError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setDateError(null);
    setSubmitError(null);

    if (!isValidIsoDate(targetDate)) {
      setDateError('Please choose a valid target date.');
      return;
    }
    if (selectedExpenses.length === 0) {
      setSubmitError('Select at least one expense to repeat.');
      return;
    }

    setSubmitting(true);
    try {
      await onConfirmRepeat(targetDate, selectedExpenses);
      onClose();
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : 'Could not add repeated expenses.'
      );
      setSubmitting(false);
    }
  };

  const addButtonLabel =
    selectedExpenses.length === 1
      ? 'Add 1 expense'
      : `Add ${selectedExpenses.length} expenses`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="repeat-day-title"
        data-testid="repeat-day-modal"
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 shadow-xl max-h-[92dvh] flex flex-col overflow-hidden"
      >
        {/* Mobile grab handle */}
        <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
          <span
            className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700"
            aria-hidden="true"
          />
        </div>

        {/* Header */}
        <div className="px-5 pt-2.5 sm:pt-5 pb-3.5 flex items-start justify-between gap-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div className="min-w-0">
            <h2
              id="repeat-day-title"
              className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50 flex items-center gap-2"
            >
              <Repeat2
                className="w-5 h-5 text-teal-700 dark:text-teal-400 shrink-0"
                aria-hidden="true"
              />
              <span>Repeat day</span>
            </h2>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              From {formatDisplayDate(sourceDate)} · copies category and payment account
            </p>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close repeat day sheet"
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="flex flex-col min-h-0 flex-1">
          {/* Scrollable checklist + target date */}
          <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="repeat-target-date"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Add to date
              </label>
              <input
                id="repeat-target-date"
                type="date"
                value={targetDate}
                onFocus={(event) => keepInputVisibleOnMobile(event.currentTarget)}
                onChange={(event) => {
                  setTargetDate(event.target.value);
                  if (dateError) setDateError(null);
                }}
                aria-invalid={dateError ? 'true' : 'false'}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-base sm:text-sm font-medium text-slate-900 dark:text-slate-50 tabular-nums focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
              />
              {dateError && (
                <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">
                  {dateError}
                </p>
              )}
              {isFutureDateWarning && (
                <div
                  role="status"
                  className="rounded-xl border border-amber-300 dark:border-amber-700/80 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 flex items-center gap-2 text-xs font-medium text-amber-900 dark:text-amber-200"
                >
                  <AlertTriangle
                    className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0"
                    aria-hidden="true"
                  />
                  <span>Heads up: {targetDate} is more than 1 day in the future.</span>
                </div>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 tabular-nums">
                  {selectedExpenses.length} of {expenses.length} selected
                </span>
                {expenses.length > 1 && (
                  <button
                    type="button"
                    onClick={handleToggleAll}
                    className="min-h-[36px] px-2 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline"
                  >
                    {allSelected ? 'Untick all' : 'Tick all'}
                  </button>
                )}
              </div>

              <ul
                data-testid="repeat-day-checklist"
                className="divide-y divide-slate-100 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden"
              >
                {expenses.map((expense) => {
                  const isChecked = selectedIds.has(expense.id);
                  const potName =
                    expense.potId &&
                    expense.potId !== defaultPotId &&
                    potNameById?.get(expense.potId);
                  return (
                    <li key={expense.id}>
                      <label className="min-h-[54px] px-3.5 py-2.5 flex items-center gap-3 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors">
                        <span
                          className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                            isChecked
                              ? 'bg-teal-700 border-teal-700 dark:bg-teal-500 dark:border-teal-500 text-white'
                              : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleItem(expense.id)}
                            className="sr-only"
                            aria-label={`${expense.item}, ${formatInr(expense.amountPaise)}`}
                          />
                          {isChecked && <Check className="w-3.5 h-3.5 stroke-[3]" aria-hidden="true" />}
                        </span>

                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-sm font-medium truncate ${
                              isChecked
                                ? 'text-slate-900 dark:text-slate-100'
                                : 'text-slate-400 dark:text-slate-500 line-through'
                            }`}
                          >
                            {expense.item}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                            {expense.category}
                            {potName ? ` · ${potName}` : ''}
                            {expense.note ? ` · ${expense.note}` : ''}
                          </p>
                        </div>

                        <span
                          className={`text-sm font-semibold tabular-nums shrink-0 ${
                            isChecked
                              ? 'text-slate-900 dark:text-slate-50'
                              : 'text-slate-400 dark:text-slate-500'
                          }`}
                        >
                          {formatInr(expense.amountPaise)}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>

            {submitError && (
              <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">
                {submitError}
              </p>
            )}
          </div>

          {/* Sticky safe-area footer */}
          <div className="px-5 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5 shrink-0">
            <div className="flex items-center justify-between text-sm">
              <span className="font-medium text-slate-600 dark:text-slate-400">
                Selected total
              </span>
              <span
                data-testid="repeat-day-total"
                className="text-base font-bold tabular-nums text-slate-900 dark:text-slate-50"
              >
                {formatInr(selectedTotalPaise)}
              </span>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="submit"
                disabled={submitting || selectedExpenses.length === 0}
                data-testid="repeat-day-confirm-button"
                className="flex-1 min-h-[44px] px-4 inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 active:scale-[0.98] dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-50 text-white text-sm font-semibold whitespace-nowrap transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
              >
                <span>{submitting ? 'Adding…' : addButtonLabel}</span>
              </button>

              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-sm font-medium whitespace-nowrap hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
