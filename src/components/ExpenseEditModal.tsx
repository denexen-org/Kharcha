import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, Trash2, X } from 'lucide-react';
import { MAX_NOTE_LENGTH, type Expense, type ExpenseCategory, type MoneyPot } from '../types/models';
import {
  CONFIRM_THRESHOLD_PAISE,
  MAX_ITEM_LENGTH,
  evaluatePlusMinusExpression,
  formatItemName,
} from '../lib/parseExpense';
import { formatInr } from '../utils/money';
import {
  isDateMoreThanOneDayInFuture,
  isValidIsoDate,
  keepInputVisibleOnMobile,
  validateExpenseAmountPaise,
} from '../lib/validation';
import type { ExpenseEditPatch } from '../firebase/expenses';

interface ExpenseEditModalProps {
  expense: Expense;
  todayDate: string;
  availableCategories: ExpenseCategory[];
  pots?: MoneyPot[];
  defaultPotId?: string | null;
  onSave: (expenseId: string, patch: ExpenseEditPatch, originalExpense: Expense) => void;
  onDelete: (expense: Expense) => void;
  onClose: () => void;
}

function paiseToEditableRupees(amountPaise: number): string {
  const rupees = amountPaise / 100;
  return amountPaise % 100 === 0 ? String(Math.round(rupees)) : rupees.toFixed(2);
}

export function ExpenseEditModal({
  expense,
  todayDate,
  availableCategories,
  pots = [],
  defaultPotId = null,
  onSave,
  onDelete,
  onClose,
}: ExpenseEditModalProps) {
  const [itemInput, setItemInput] = useState(expense.item);
  const [amountInput, setAmountInput] = useState(
    expense.amountNote ?? paiseToEditableRupees(expense.amountPaise)
  );
  const [dateInput, setDateInput] = useState(expense.date);
  const [categoryInput, setCategoryInput] = useState<ExpenseCategory>(expense.category);
  const [potInput, setPotInput] = useState<string>(
    expense.potId ?? defaultPotId ?? pots.find((p) => !p.archived)?.id ?? ''
  );
  const [noteInput, setNoteInput] = useState(expense.note ?? '');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pendingLargePatch, setPendingLargePatch] = useState<ExpenseEditPatch | null>(null);

  const categoryOptions = availableCategories.includes(expense.category)
    ? availableCategories
    : [expense.category, ...availableCategories];

  const potOptions = pots.filter((p) => !p.archived || p.id === expense.potId);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const formattedItem = formatItemName(itemInput);
    if (!formattedItem) {
      setErrorMessage('Please enter an item name.');
      return;
    }
    if (Array.from(formattedItem).length > MAX_ITEM_LENGTH) {
      setErrorMessage(`Keep item names under ${MAX_ITEM_LENGTH} characters.`);
      return;
    }

    const evaluated = evaluatePlusMinusExpression(amountInput);
    if (!evaluated.ok) {
      setErrorMessage(
        evaluated.reason === 'non-positive'
          ? 'Amount must be more than ₹0.'
          : 'Amount can only use numbers, +, and - (for example, 14+10).'
      );
      return;
    }

    const amountCapError = validateExpenseAmountPaise(evaluated.paise);
    if (amountCapError) {
      setErrorMessage(amountCapError);
      return;
    }

    if (!isValidIsoDate(dateInput)) {
      setErrorMessage('Please choose a valid calendar date.');
      return;
    }

    const trimmedNote = noteInput.trim();
    if (Array.from(trimmedNote).length > MAX_NOTE_LENGTH) {
      setErrorMessage(`Keep notes under ${MAX_NOTE_LENGTH} characters.`);
      return;
    }

    const resolvedPotId =
      potOptions.length > 0 && potInput
        ? potInput === defaultPotId && !expense.potId
          ? undefined
          : potInput
        : expense.potId;

    const patch: ExpenseEditPatch = {
      item: formattedItem,
      amountPaise: evaluated.paise,
      amountNote: evaluated.note,
      note: trimmedNote || undefined,
      date: dateInput,
      category: categoryInput,
      potId: resolvedPotId,
    };

    if (evaluated.paise > CONFIRM_THRESHOLD_PAISE) {
      setErrorMessage(null);
      setPendingLargePatch(patch);
      return;
    }

    onSave(expense.id, patch, expense);
  };

  const isFutureDateWarning = isDateMoreThanOneDayInFuture(dateInput, todayDate);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-expense-title"
        data-testid="expense-edit-modal"
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 shadow-xl max-h-[92dvh] flex flex-col overflow-hidden"
      >
        {/* Mobile grab handle */}
        <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
          <span className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" aria-hidden="true" />
        </div>

        <div className="px-5 pt-3 sm:pt-5 pb-4 flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <h2
            id="edit-expense-title"
            className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50"
          >
            Edit expense
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit dialog"
            className="min-h-[44px] min-w-[44px] -mr-2 inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="flex flex-col min-h-0 flex-1">
          <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="edit-expense-item"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Item
            </label>
            <input
              id="edit-expense-item"
              type="text"
              maxLength={80}
              autoFocus
              value={itemInput}
              onFocus={(event) => keepInputVisibleOnMobile(event.currentTarget)}
              onChange={(event) => {
                setItemInput(event.target.value);
                if (errorMessage) setErrorMessage(null);
                if (pendingLargePatch) setPendingLargePatch(null);
              }}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-base text-slate-900 dark:text-slate-50 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 focus:ring-2 focus:ring-teal-600/20"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label
                htmlFor="edit-expense-amount"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Amount (₹)
              </label>
              <input
                id="edit-expense-amount"
                type="text"
                inputMode="text"
                value={amountInput}
                onFocus={(event) => keepInputVisibleOnMobile(event.currentTarget)}
                onChange={(event) => {
                  setAmountInput(event.target.value);
                  if (errorMessage) setErrorMessage(null);
                  if (pendingLargePatch) setPendingLargePatch(null);
                }}
                placeholder="e.g. 24 or 14+10"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-base tabular-nums text-slate-900 dark:text-slate-50 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 focus:ring-2 focus:ring-teal-600/20"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="edit-expense-date"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Date
              </label>
              <input
                id="edit-expense-date"
                type="date"
                value={dateInput}
                onFocus={(event) => keepInputVisibleOnMobile(event.currentTarget)}
                onChange={(event) => {
                  setDateInput(event.target.value);
                  if (errorMessage) setErrorMessage(null);
                }}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-medium tabular-nums text-slate-900 dark:text-slate-50 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 focus:ring-2 focus:ring-teal-600/20"
              />
            </div>
          </div>

          {isFutureDateWarning && (
            <div
              role="status"
              className="rounded-xl border border-amber-300 dark:border-amber-700/80 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 flex items-center gap-2 text-xs font-medium text-amber-900 dark:text-amber-200"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" aria-hidden="true" />
              <span>Heads up: {dateInput} is more than 1 day in the future.</span>
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="edit-expense-category"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Category
            </label>
            <select
              id="edit-expense-category"
              value={categoryInput}
              onFocus={(event) => keepInputVisibleOnMobile(event.currentTarget)}
              onChange={(event) => setCategoryInput(event.target.value as ExpenseCategory)}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-medium text-slate-900 dark:text-slate-50 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 focus:ring-2 focus:ring-teal-600/20 cursor-pointer"
            >
              {categoryOptions.map((category) => (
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

          {potOptions.length > 0 && (
            <div className="space-y-1.5">
              <label
                htmlFor="edit-expense-pot"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Paid from
              </label>
              <select
                id="edit-expense-pot"
                value={potInput}
                onFocus={(event) => keepInputVisibleOnMobile(event.currentTarget)}
                onChange={(event) => setPotInput(event.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-medium text-slate-900 dark:text-slate-50 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 focus:ring-2 focus:ring-teal-600/20 cursor-pointer"
              >
                {potOptions.map((pot) => (
                  <option
                    key={pot.id}
                    value={pot.id}
                    className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                  >
                    {pot.name}
                    {pot.id === defaultPotId ? ' (Default)' : ''}
                    {pot.archived ? ' (Archived)' : ''}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="edit-expense-note"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Note <span className="font-normal text-slate-500 dark:text-slate-400">(optional)</span>
              </label>
              {noteInput.trim().length > 0 && (
                <span className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                  {Array.from(noteInput.trim()).length}/{MAX_NOTE_LENGTH}
                </span>
              )}
            </div>
            <input
              id="edit-expense-note"
              type="text"
              autoComplete="off"
              value={noteInput}
              onFocus={(event) => keepInputVisibleOnMobile(event.currentTarget)}
              onChange={(event) => {
                setNoteInput(event.target.value);
                if (errorMessage) setErrorMessage(null);
              }}
              placeholder="Optional note (max 100 chars)"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-base text-slate-900 dark:text-slate-50 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 focus:ring-2 focus:ring-teal-600/20"
            />
          </div>

          {errorMessage && (
            <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">
              {errorMessage}
            </p>
          )}

          {pendingLargePatch && (
            <div
              role="alertdialog"
              aria-label="Confirm large edited amount"
              className="rounded-xl border border-amber-300 dark:border-amber-700/80 bg-amber-50 dark:bg-amber-950/40 p-3.5 space-y-2.5"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle
                  className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
                <p className="text-xs font-medium text-amber-950 dark:text-amber-100 leading-snug">
                  Confirm saving {formatInr(pendingLargePatch.amountPaise)} for &ldquo;{pendingLargePatch.item}&rdquo;?
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSave(expense.id, pendingLargePatch, expense)}
                  className="min-h-[44px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-semibold whitespace-nowrap"
                >
                  Confirm {formatInr(pendingLargePatch.amountPaise)}
                </button>
                <button
                  type="button"
                  onClick={() => setPendingLargePatch(null)}
                  className="min-h-[44px] px-3.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 text-sm font-medium whitespace-nowrap"
                >
                  Back
                </button>
              </div>
            </div>
          )}

          </div>

          <div className="shrink-0 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <button
              type="button"
              onClick={() => onDelete(expense)}
              className="min-h-[44px] px-4 inline-flex items-center justify-center gap-2 rounded-xl border border-rose-200 dark:border-rose-800/80 bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-950/60 text-sm font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
            >
              <Trash2 className="w-4 h-4" aria-hidden="true" />
              <span>Delete</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="flex-1 sm:flex-none min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 text-sm font-medium whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex-1 sm:flex-none min-h-[44px] px-5 rounded-xl bg-teal-700 hover:bg-teal-800 active:scale-[0.98] dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-semibold whitespace-nowrap transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
              >
                Save changes
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
