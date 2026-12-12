import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, Plus, X } from 'lucide-react';
import {
  MAX_NOTE_LENGTH,
  type CategoryRule,
  type ExpenseCategory,
  type LearnedCategoryMap,
  type LearnedPotMap,
  type MoneyPot,
} from '../types/models';
import {
  CONFIRM_THRESHOLD_PAISE,
  MAX_ITEM_LENGTH,
  formatItemName,
  inferExpenseCategory,
  normalizeItemKey,
} from '../lib/parseExpense';
import {
  isDateMoreThanOneDayInFuture,
  isValidIsoDate,
  keepInputVisibleOnMobile,
  validateExpenseAmountPaise,
} from '../lib/validation';
import { formatInr } from '../utils/money';

export interface ManualExpenseSubmission {
  item: string;
  amountPaise: number;
  category: ExpenseCategory;
  date: string;
  note?: string;
  potId?: string;
}

interface ManualExpenseModalProps {
  todayDate: string;
  defaultDate: string;
  initialItem?: string;
  initialFocus?: 'item' | 'amount';
  availableCategories: ExpenseCategory[];
  categoryRules: CategoryRule[];
  learnedCategories: LearnedCategoryMap;
  activePots?: MoneyPot[];
  defaultPotId?: string | null;
  learnedPots?: LearnedPotMap;
  onSaveExpense: (submission: ManualExpenseSubmission) => void;
  onClose: () => void;
}

interface FieldErrors {
  item?: string;
  amount?: string;
  date?: string;
  note?: string;
}

interface PendingLargeSubmission {
  submission: ManualExpenseSubmission;
  addAnother: boolean;
}

function parseManualRupeesToPaise(
  rawValue: string
): { ok: true; paise: number } | { ok: false; error: string } {
  const cleaned = rawValue.trim().replace(/[₹,\s]+/g, '');
  if (!cleaned) {
    return { ok: false, error: 'Please enter an amount in ₹.' };
  }
  if (cleaned.startsWith('-')) {
    return { ok: false, error: 'Amount must be greater than ₹0.' };
  }
  if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) {
    return { ok: false, error: 'Enter a valid amount with up to 2 decimals (e.g. 250 or 149.50).' };
  }
  const rupees = Number(cleaned);
  if (!Number.isFinite(rupees)) {
    return { ok: false, error: 'Enter a valid amount in ₹.' };
  }
  const paise = Math.round(rupees * 100);
  const capError = validateExpenseAmountPaise(paise);
  if (capError) {
    return { ok: false, error: capError };
  }
  return { ok: true, paise };
}

function pickInitialCategory(
  initialItem: string,
  availableCategories: ExpenseCategory[],
  categoryRules: CategoryRule[],
  learnedCategories: LearnedCategoryMap
): ExpenseCategory {
  const fallback = availableCategories.includes('Other')
    ? 'Other'
    : (availableCategories[0] ?? 'Other');

  if (!initialItem.trim()) return fallback;
  const inferred = inferExpenseCategory(initialItem, categoryRules, learnedCategories);
  return inferred || fallback;
}

function pickInitialPotId(
  itemName: string,
  activePots: MoneyPot[],
  defaultPotId: string | null | undefined,
  learnedPots: LearnedPotMap | undefined
): string {
  if (activePots.length === 0) return '';
  const key = normalizeItemKey(itemName);
  if (key && learnedPots && learnedPots[key]) {
    const learnedId = learnedPots[key];
    if (activePots.some((pot) => pot.id === learnedId)) {
      return learnedId;
    }
  }
  if (defaultPotId && activePots.some((pot) => pot.id === defaultPotId)) {
    return defaultPotId;
  }
  return activePots[0].id;
}

export function ManualExpenseModal({
  todayDate,
  defaultDate,
  initialItem = '',
  initialFocus = 'item',
  availableCategories,
  categoryRules,
  learnedCategories,
  activePots = [],
  defaultPotId = null,
  learnedPots,
  onSaveExpense,
  onClose,
}: ManualExpenseModalProps) {
  const [itemInput, setItemInput] = useState(initialItem);
  const [amountInput, setAmountInput] = useState('');
  const [categoryInput, setCategoryInput] = useState<ExpenseCategory>(() =>
    pickInitialCategory(initialItem, availableCategories, categoryRules, learnedCategories)
  );
  const [categoryLocked, setCategoryLocked] = useState<boolean>(false);
  const [potInput, setPotInput] = useState<string>(() =>
    pickInitialPotId(initialItem, activePots, defaultPotId, learnedPots)
  );
  const [potLocked, setPotLocked] = useState<boolean>(false);
  const [dateInput, setDateInput] = useState<string>(defaultDate);
  const [noteInput, setNoteInput] = useState<string>('');
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [pendingLarge, setPendingLarge] = useState<PendingLargeSubmission | null>(null);
  const [savedNotice, setSavedNotice] = useState<{ label: string; count: number } | null>(null);

  const itemInputRef = useRef<HTMLInputElement>(null);
  const amountInputRef = useRef<HTMLInputElement>(null);

  const categoryOptions = useMemo(() => {
    const unique = new Set<ExpenseCategory>(availableCategories);
    if (categoryInput) unique.add(categoryInput);
    if (unique.size === 0) unique.add('Other');
    return Array.from(unique);
  }, [availableCategories, categoryInput]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (initialFocus === 'amount') {
        amountInputRef.current?.focus();
      } else {
        itemInputRef.current?.focus();
      }
    }, 20);
    return () => window.clearTimeout(timer);
  }, [initialFocus]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const handleItemChange = (nextValue: string) => {
    setItemInput(nextValue);
    if (fieldErrors.item) {
      setFieldErrors((prev) => ({ ...prev, item: undefined }));
    }
    if (pendingLarge) setPendingLarge(null);

    if (!categoryLocked) {
      const inferred = pickInitialCategory(
        nextValue,
        availableCategories,
        categoryRules,
        learnedCategories
      );
      setCategoryInput(inferred);
    }

    if (!potLocked && activePots.length > 0) {
      setPotInput(pickInitialPotId(nextValue, activePots, defaultPotId, learnedPots));
    }
  };

  const validateAllFields = (): ManualExpenseSubmission | null => {
    const errors: FieldErrors = {};

    const formattedItem = formatItemName(itemInput);
    if (!formattedItem) {
      errors.item = 'Please enter an item name.';
    } else if (Array.from(formattedItem).length > MAX_ITEM_LENGTH) {
      errors.item = `Keep item names under ${MAX_ITEM_LENGTH} characters.`;
    }

    const parsedAmount = parseManualRupeesToPaise(amountInput);
    if (!parsedAmount.ok) {
      errors.amount = parsedAmount.error;
    }

    if (!isValidIsoDate(dateInput)) {
      errors.date = 'Please choose a valid calendar date.';
    }

    const trimmedNote = noteInput.trim();
    if (Array.from(trimmedNote).length > MAX_NOTE_LENGTH) {
      errors.note = `Keep notes under ${MAX_NOTE_LENGTH} characters.`;
    }

    setFieldErrors(errors);

    if (errors.item) {
      itemInputRef.current?.focus();
      return null;
    }
    if (errors.amount) {
      amountInputRef.current?.focus();
      return null;
    }
    if (errors.date || errors.note || !parsedAmount.ok) {
      return null;
    }

    const resolvedPotId =
      activePots.length > 0 && potInput
        ? potInput
        : undefined;

    return {
      item: formattedItem,
      amountPaise: parsedAmount.paise,
      category: categoryInput || 'Other',
      date: dateInput,
      note: trimmedNote || undefined,
      potId: resolvedPotId,
    };
  };

  const commitSubmission = (submission: ManualExpenseSubmission, addAnother: boolean) => {
    onSaveExpense(submission);
    setPendingLarge(null);

    if (addAnother) {
      setItemInput('');
      setAmountInput('');
      setNoteInput('');
      setFieldErrors({});
      // Keep current date and category for quick consecutive entries
      setCategoryLocked(true);
      setSavedNotice((prev) => ({
        label: `Saved ${submission.item} · ${formatInr(submission.amountPaise)}`,
        count: (prev?.count ?? 0) + 1,
      }));
      requestAnimationFrame(() => {
        itemInputRef.current?.focus();
      });
    } else {
      onClose();
    }
  };

  const attemptSave = (addAnother: boolean) => {
    const submission = validateAllFields();
    if (!submission) return;

    if (submission.amountPaise > CONFIRM_THRESHOLD_PAISE) {
      setPendingLarge({ submission, addAnother });
      return;
    }

    commitSubmission(submission, addAnother);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    attemptSave(false);
  };

  const isFutureDateWarning = isDateMoreThanOneDayInFuture(dateInput, todayDate);
  const itemCharCount = Array.from(itemInput.trim()).length;
  const noteCharCount = Array.from(noteInput.trim()).length;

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
        aria-labelledby="manual-expense-title"
        data-testid="manual-expense-modal"
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 shadow-xl max-h-[92dvh] flex flex-col overflow-hidden"
      >
        {/* Mobile grab handle */}
        <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
          <span className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" aria-hidden="true" />
        </div>

        {/* Sticky header */}
        <div className="px-5 pt-2.5 sm:pt-5 pb-3.5 flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <h2
            id="manual-expense-title"
            className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50"
          >
            Add expense
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close add expense sheet"
            className="min-h-[44px] min-w-[44px] -mr-2 inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="flex flex-col min-h-0 flex-1">
          {/* Scrollable form body so mobile keyboard never blocks inputs or Save button */}
          <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-4">
            {savedNotice && (
              <div
                role="status"
                data-testid="manual-saved-notice"
                className="rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/80 dark:bg-teal-950/40 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-medium text-teal-900 dark:text-teal-200"
              >
                <span className="inline-flex items-center gap-2 min-w-0 truncate">
                  <CheckCircle2 className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
                  <span className="truncate">{savedNotice.label}</span>
                </span>
                {savedNotice.count > 1 && (
                  <span className="tabular-nums text-teal-700 dark:text-teal-400 font-semibold shrink-0">
                    {savedNotice.count} added
                  </span>
                )}
              </div>
            )}

            {/* Item */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="manual-expense-item"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Item <span className="text-rose-600 dark:text-rose-400" aria-hidden="true">*</span>
                </label>
                {itemCharCount > 45 && (
                  <span
                    className={`text-[11px] tabular-nums ${
                      itemCharCount > MAX_ITEM_LENGTH
                        ? 'text-rose-700 dark:text-rose-400 font-semibold'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {itemCharCount}/{MAX_ITEM_LENGTH}
                  </span>
                )}
              </div>
              <input
                ref={itemInputRef}
                id="manual-expense-item"
                type="text"
                autoComplete="off"
                value={itemInput}
                onFocus={(event) => keepInputVisibleOnMobile(event.currentTarget)}
                onChange={(event) => handleItemChange(event.target.value)}
                placeholder="e.g. Pizza, Tea, Metro pass"
                aria-required="true"
                aria-invalid={fieldErrors.item ? 'true' : 'false'}
                aria-describedby={fieldErrors.item ? 'manual-item-error' : undefined}
                className={`w-full min-h-[44px] px-3.5 rounded-xl border bg-slate-50 dark:bg-slate-950 text-base text-slate-900 dark:text-slate-50 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                  fieldErrors.item
                    ? 'border-rose-500 focus:border-rose-600 focus:ring-rose-500/20'
                    : 'border-slate-300 dark:border-slate-700 focus:border-teal-600 dark:focus:border-teal-400 focus:ring-teal-600/20'
                }`}
              />
              {fieldErrors.item && (
                <p id="manual-item-error" role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">
                  {fieldErrors.item}
                </p>
              )}
            </div>

            {/* Amount & Date */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <label
                  htmlFor="manual-expense-amount"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Amount (₹) <span className="text-rose-600 dark:text-rose-400" aria-hidden="true">*</span>
                </label>
                <input
                  ref={amountInputRef}
                  id="manual-expense-amount"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={amountInput}
                  onFocus={(event) => keepInputVisibleOnMobile(event.currentTarget)}
                  onChange={(event) => {
                    setAmountInput(event.target.value);
                    if (fieldErrors.amount) {
                      setFieldErrors((prev) => ({ ...prev, amount: undefined }));
                    }
                    if (pendingLarge) setPendingLarge(null);
                  }}
                  placeholder="e.g. 250"
                  aria-required="true"
                  aria-invalid={fieldErrors.amount ? 'true' : 'false'}
                  aria-describedby={fieldErrors.amount ? 'manual-amount-error' : undefined}
                  className={`w-full min-h-[44px] px-3.5 rounded-xl border bg-slate-50 dark:bg-slate-950 text-base tabular-nums text-slate-900 dark:text-slate-50 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                    fieldErrors.amount
                      ? 'border-rose-500 focus:border-rose-600 focus:ring-rose-500/20'
                      : 'border-slate-300 dark:border-slate-700 focus:border-teal-600 dark:focus:border-teal-400 focus:ring-teal-600/20'
                  }`}
                />
                {fieldErrors.amount && (
                  <p id="manual-amount-error" role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">
                    {fieldErrors.amount}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="manual-expense-date"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Date
                </label>
                <input
                  id="manual-expense-date"
                  type="date"
                  value={dateInput}
                  onFocus={(event) => keepInputVisibleOnMobile(event.currentTarget)}
                  onChange={(event) => {
                    setDateInput(event.target.value);
                    if (fieldErrors.date) {
                      setFieldErrors((prev) => ({ ...prev, date: undefined }));
                    }
                  }}
                  aria-invalid={fieldErrors.date ? 'true' : 'false'}
                  aria-describedby={fieldErrors.date ? 'manual-date-error' : undefined}
                  className={`w-full min-h-[44px] px-3.5 rounded-xl border bg-slate-50 dark:bg-slate-950 text-sm font-medium tabular-nums text-slate-900 dark:text-slate-50 focus:outline-none focus:ring-2 ${
                    fieldErrors.date
                      ? 'border-rose-500 focus:border-rose-600 focus:ring-rose-500/20'
                      : 'border-slate-300 dark:border-slate-700 focus:border-teal-600 dark:focus:border-teal-400 focus:ring-teal-600/20'
                  }`}
                />
                {fieldErrors.date && (
                  <p id="manual-date-error" role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">
                    {fieldErrors.date}
                  </p>
                )}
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

            {/* Category */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="manual-expense-category"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Category
                </label>
                {!categoryLocked && itemInput.trim().length > 0 && (
                  <span className="text-[11px] font-medium text-teal-700 dark:text-teal-400">
                    Auto-selected
                  </span>
                )}
              </div>
              <select
                id="manual-expense-category"
                value={categoryInput}
                onFocus={(event) => keepInputVisibleOnMobile(event.currentTarget)}
                onChange={(event) => {
                  setCategoryInput(event.target.value as ExpenseCategory);
                  setCategoryLocked(true);
                }}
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

            {/* Paid from pot (only shown when money pots are set up) */}
            {activePots.length > 0 && (
              <div className="space-y-1.5">
                <label
                  htmlFor="manual-expense-pot"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Paid from
                </label>
                <select
                  id="manual-expense-pot"
                  value={potInput}
                  onFocus={(event) => keepInputVisibleOnMobile(event.currentTarget)}
                  onChange={(event) => {
                    setPotInput(event.target.value);
                    setPotLocked(true);
                  }}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-medium text-slate-900 dark:text-slate-50 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 focus:ring-2 focus:ring-teal-600/20 cursor-pointer"
                >
                  {activePots.map((pot) => (
                    <option
                      key={pot.id}
                      value={pot.id}
                      className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                    >
                      {pot.name}
                      {pot.id === defaultPotId ? ' (Default)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Optional Note */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="manual-expense-note"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Note <span className="font-normal text-slate-500 dark:text-slate-400">(optional)</span>
                </label>
                {noteCharCount > 0 && (
                  <span
                    className={`text-[11px] tabular-nums ${
                      noteCharCount > MAX_NOTE_LENGTH
                        ? 'text-rose-700 dark:text-rose-400 font-semibold'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {noteCharCount}/{MAX_NOTE_LENGTH}
                  </span>
                )}
              </div>
              <input
                id="manual-expense-note"
                type="text"
                autoComplete="off"
                value={noteInput}
                onFocus={(event) => keepInputVisibleOnMobile(event.currentTarget)}
                onChange={(event) => {
                  setNoteInput(event.target.value);
                  if (fieldErrors.note) {
                    setFieldErrors((prev) => ({ ...prev, note: undefined }));
                  }
                }}
                placeholder="e.g. Split with friends, paid via UPI"
                aria-invalid={fieldErrors.note ? 'true' : 'false'}
                aria-describedby={fieldErrors.note ? 'manual-note-error' : undefined}
                className={`w-full min-h-[44px] px-3.5 rounded-xl border bg-slate-50 dark:bg-slate-950 text-base text-slate-900 dark:text-slate-50 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                  fieldErrors.note
                    ? 'border-rose-500 focus:border-rose-600 focus:ring-rose-500/20'
                    : 'border-slate-300 dark:border-slate-700 focus:border-teal-600 dark:focus:border-teal-400 focus:ring-teal-600/20'
                }`}
              />
              {fieldErrors.note && (
                <p id="manual-note-error" role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">
                  {fieldErrors.note}
                </p>
              )}
            </div>

            {pendingLarge && (
              <div
                role="alertdialog"
                aria-label="Confirm large expense"
                className="rounded-xl border border-amber-300 dark:border-amber-700/80 bg-amber-50 dark:bg-amber-950/40 p-3.5 space-y-2.5"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle
                    className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <p className="text-xs font-medium text-amber-950 dark:text-amber-100 leading-snug">
                    Confirm saving {formatInr(pendingLarge.submission.amountPaise)} for &ldquo;
                    {pendingLarge.submission.item}&rdquo;?
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => commitSubmission(pendingLarge.submission, pendingLarge.addAnother)}
                    className="min-h-[44px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-semibold whitespace-nowrap"
                  >
                    Confirm {formatInr(pendingLarge.submission.amountPaise)}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingLarge(null)}
                    className="min-h-[44px] px-3.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 text-sm font-medium whitespace-nowrap"
                  >
                    Back
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Sticky action footer always reachable above mobile keyboard */}
          <div className="shrink-0 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] space-y-2">
            <div className="flex items-center gap-2">
              <button
                type="submit"
                className="min-w-[92px] sm:flex-1 min-h-[44px] px-4 inline-flex items-center justify-center rounded-xl bg-teal-700 hover:bg-teal-800 active:scale-[0.98] dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-semibold whitespace-nowrap transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => attemptSave(true)}
                className="flex-1 min-h-[44px] px-3 inline-flex items-center justify-center gap-1.5 rounded-xl border border-teal-600 dark:border-teal-500 bg-teal-50/70 dark:bg-teal-950/40 hover:bg-teal-100/80 dark:hover:bg-teal-950/70 text-teal-800 dark:text-teal-300 text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
              >
                <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Save &amp; add another</span>
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
            >
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
