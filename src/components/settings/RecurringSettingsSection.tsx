import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CalendarClock,
  Check,
  Loader2,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  MAX_RECURRING_BILLS,
  MAX_RECURRING_NAME_LENGTH,
  type ExpenseCategory,
  type MoneyPot,
  type RecurringBill,
} from '../../types/models';
import type { RecurringBillInput } from '../../firebase/recurring';
import type { EvaluatedRecurringBill } from '../../lib/spendingInsights';
import { keepInputVisibleOnMobile, validatePositiveRupeesInput } from '../../lib/validation';
import { formatInr, paiseToRupeesInput } from '../../utils/money';

interface RecurringSettingsSectionProps {
  bills: RecurringBill[];
  evaluatedById: Map<string, EvaluatedRecurringBill>;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  availableCategories: ExpenseCategory[];
  activePots: MoneyPot[];
  defaultPotId: string | null;
  potNameById: Map<string, string>;
  onCreateBill: (input: RecurringBillInput) => Promise<void>;
  onUpdateBill: (id: string, input: RecurringBillInput) => Promise<void>;
  onToggleBillActive: (id: string, active: boolean) => Promise<void>;
  onDeleteBill: (id: string) => Promise<void>;
}

const DAY_OPTIONS = Array.from({ length: 31 }, (_, i) => i + 1);

function ordinalDay(day: number): string {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  const mod10 = day % 10;
  if (mod10 === 1) return `${day}st`;
  if (mod10 === 2) return `${day}nd`;
  if (mod10 === 3) return `${day}rd`;
  return `${day}th`;
}

export function RecurringSettingsSection({
  bills,
  evaluatedById,
  loading = false,
  error = null,
  onRetry,
  availableCategories,
  activePots,
  defaultPotId,
  potNameById,
  onCreateBill,
  onUpdateBill,
  onToggleBillActive,
  onDeleteBill,
}: RecurringSettingsSectionProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>(
    availableCategories.includes('Rent & Bills')
      ? 'Rent & Bills'
      : (availableCategories[0] ?? 'Other')
  );
  const [dayOfMonth, setDayOfMonth] = useState<number>(1);
  const [potId, setPotId] = useState<string>(defaultPotId ?? '');
  const [active, setActive] = useState<boolean>(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const defaultCategory = availableCategories.includes('Rent & Bills')
    ? 'Rent & Bills'
    : (availableCategories[0] ?? 'Other');

  const openAddForm = () => {
    setFormError(null);
    setActionError(null);
    setEditingId(null);
    setName('');
    setAmountInput('');
    setCategory(defaultCategory);
    setDayOfMonth(1);
    setPotId(defaultPotId ?? '');
    setActive(true);
    setFormOpen(true);
  };

  const openEditForm = (bill: RecurringBill) => {
    setFormError(null);
    setActionError(null);
    setEditingId(bill.id);
    setName(bill.name);
    setAmountInput(paiseToRupeesInput(bill.amountPaise));
    setCategory(bill.category);
    setDayOfMonth(bill.dayOfMonth);
    const hasActivePot = Boolean(bill.potId && activePots.some((pot) => pot.id === bill.potId));
    setPotId(hasActivePot ? (bill.potId ?? '') : (defaultPotId ?? activePots[0]?.id ?? ''));
    setActive(bill.active);
    setFormOpen(true);
  };

  const closeForm = () => {
    setFormOpen(false);
    setEditingId(null);
    setFormError(null);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    const cleanName = name.replace(/\s+/g, ' ').trim();
    if (!cleanName) {
      setFormError('Enter a bill name (e.g. Hostel rent, Wi-Fi).');
      return;
    }
    if (Array.from(cleanName).length > MAX_RECURRING_NAME_LENGTH) {
      setFormError(`Name must be ${MAX_RECURRING_NAME_LENGTH} characters or less.`);
      return;
    }
    if (!editingId && bills.length >= MAX_RECURRING_BILLS) {
      setFormError(`You can save up to ${MAX_RECURRING_BILLS} recurring bills.`);
      return;
    }

    const parsedAmount = validatePositiveRupeesInput(amountInput);
    if (!parsedAmount.ok) {
      setFormError(parsedAmount.error);
      return;
    }

    const isSelectedPotActive = Boolean(potId && activePots.some((pot) => pot.id === potId));
    const resolvedPotId = isSelectedPotActive && potId !== defaultPotId ? potId : undefined;
    const payload: RecurringBillInput = {
      name: cleanName,
      amountPaise: parsedAmount.paise,
      category: category || 'Other',
      dayOfMonth,
      potId: resolvedPotId,
      active,
    };

    setSaving(true);
    try {
      if (editingId) {
        await onUpdateBill(editingId, payload);
      } else {
        await onCreateBill(payload);
      }
      closeForm();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not save recurring bill.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (bill: RecurringBill) => {
    setActionError(null);
    setBusyId(bill.id);
    try {
      await onToggleBillActive(bill.id, !bill.active);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not update bill.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (bill: RecurringBill) => {
    setActionError(null);
    setBusyId(bill.id);
    try {
      await onDeleteBill(bill.id);
      if (editingId === bill.id) closeForm();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not delete bill.');
    } finally {
      setBusyId(null);
    }
  };

  const categoryChoices = availableCategories.includes(category)
    ? availableCategories
    : [category, ...availableCategories];

  return (
    <section
      aria-label="Recurring bills settings"
      data-testid="settings-recurring-section"
      className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400 flex items-center justify-center shrink-0">
            <CalendarClock className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Recurring bills
            </h2>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              Monthly bills show a &ldquo;Due&rdquo; card on Today when due or overdue. Nothing is created automatically.
            </p>
          </div>
        </div>

        {!formOpen && (
          <button
            type="button"
            onClick={openAddForm}
            disabled={bills.length >= MAX_RECURRING_BILLS}
            data-testid="recurring-add-open-btn"
            className="min-h-[44px] px-3.5 inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Add bill</span>
          </button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
        >
          <div className="flex items-center gap-2 text-xs font-medium text-rose-800 dark:text-rose-200">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="min-h-[44px] px-3 inline-flex items-center gap-1.5 rounded-xl border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-900 text-xs font-semibold text-rose-800 dark:text-rose-200"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}

      {actionError && (
        <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">
          {actionError}
        </p>
      )}

      {formOpen && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          noValidate
          data-testid="recurring-bill-form"
          className="rounded-xl border border-teal-200 dark:border-teal-800/80 bg-slate-50/80 dark:bg-slate-950/60 p-4 space-y-3.5"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {editingId ? 'Edit recurring bill' : 'New recurring bill'}
            </h3>
            <button
              type="button"
              onClick={closeForm}
              aria-label="Close recurring bill form"
              className="min-h-[44px] min-w-[44px] -mr-2 inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="recurring-name"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Bill name
              </label>
              <input
                id="recurring-name"
                type="text"
                maxLength={MAX_RECURRING_NAME_LENGTH}
                value={name}
                onFocus={(event) => keepInputVisibleOnMobile(event.currentTarget)}
                onChange={(event) => {
                  setName(event.target.value);
                  if (formError) setFormError(null);
                }}
                placeholder="e.g. Hostel rent, Wi-Fi"
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-sm text-slate-900 dark:text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
              />
            </div>

            <div>
              <label
                htmlFor="recurring-amount"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Amount (₹)
              </label>
              <div className="relative">
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-slate-500"
                >
                  ₹
                </span>
                <input
                  id="recurring-amount"
                  type="text"
                  inputMode="decimal"
                  value={amountInput}
                  onFocus={(event) => keepInputVisibleOnMobile(event.currentTarget)}
                  onChange={(event) => {
                    setAmountInput(event.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="e.g. 500"
                  className="w-full min-h-[44px] pl-7 pr-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-sm tabular-nums text-slate-900 dark:text-slate-50 placeholder:text-slate-500 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="recurring-category"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Category
              </label>
              <select
                id="recurring-category"
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-sm text-slate-900 dark:text-slate-50 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
              >
                {categoryChoices.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="recurring-day"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Day of month
              </label>
              <select
                id="recurring-day"
                value={dayOfMonth}
                onChange={(event) => setDayOfMonth(Number(event.target.value))}
                className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-sm text-slate-900 dark:text-slate-50 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
              >
                {DAY_OPTIONS.map((day) => (
                  <option key={day} value={day}>
                    {ordinalDay(day)} of each month
                  </option>
                ))}
              </select>
            </div>

            {activePots.length > 0 && (
              <div className="sm:col-span-2">
                <label
                  htmlFor="recurring-pot"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Paid from
                </label>
                <select
                  id="recurring-pot"
                  value={potId}
                  onChange={(event) => setPotId(event.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-base sm:text-sm text-slate-900 dark:text-slate-50 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
                >
                  {activePots.map((pot) => (
                    <option key={pot.id} value={pot.id}>
                      {pot.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <label className="flex items-center gap-2.5 min-h-[44px] cursor-pointer text-xs font-medium text-slate-800 dark:text-slate-200">
            <input
              type="checkbox"
              checked={active}
              onChange={(event) => setActive(event.target.checked)}
              className="w-4 h-4 accent-teal-700 rounded"
            />
            <span>Active (show on Today when due)</span>
          </label>

          {formError && (
            <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">
              {formError}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-4 inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-60 text-white text-sm font-semibold"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Check className="w-4 h-4" aria-hidden="true" />
              )}
              <span>{editingId ? 'Save changes' : 'Save bill'}</span>
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={closeForm}
              className="min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {loading && bills.length === 0 ? (
        <div className="py-4 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin text-teal-700 dark:text-teal-400" aria-hidden="true" />
          <span>Loading recurring bills…</span>
        </div>
      ) : bills.length === 0 ? (
        <p className="text-xs text-slate-600 dark:text-slate-400">
          No recurring bills added yet. Add monthly bills like rent, mess fee, Wi-Fi, or mobile recharge.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          {bills.map((bill) => {
            const evaluated = evaluatedById.get(bill.id);
            const isBusy = busyId === bill.id;
            const potLabel =
              bill.potId && bill.potId !== defaultPotId
                ? potNameById.get(bill.potId)
                : undefined;

            const stateBadge =
              evaluated?.state === 'logged'
                ? 'Logged this cycle'
                : evaluated?.state === 'skipped'
                  ? 'Skipped this cycle'
                  : evaluated?.state === 'due'
                    ? evaluated.isOverdue
                      ? 'Overdue'
                      : 'Due today'
                    : evaluated?.state === 'paused'
                      ? 'Paused'
                      : `Due ${ordinalDay(bill.dayOfMonth)}`;

            return (
              <li
                key={bill.id}
                className="px-3.5 py-3 bg-white dark:bg-slate-900/60 flex items-center justify-between gap-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <p
                      className={`text-sm font-medium truncate ${
                        bill.active
                          ? 'text-slate-900 dark:text-slate-100'
                          : 'text-slate-500 dark:text-slate-400 line-through'
                      }`}
                    >
                      {bill.name}
                    </p>
                    <span className="text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100">
                      {formatInr(bill.amountPaise)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400 truncate">
                    {bill.category} · {ordinalDay(bill.dayOfMonth)} of month
                    {potLabel ? ` · ${potLabel}` : ''} · {stateBadge}
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleToggleActive(bill)}
                    aria-label={bill.active ? `Pause ${bill.name}` : `Activate ${bill.name}`}
                    title={bill.active ? 'Pause' : 'Activate'}
                    className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    {bill.active ? (
                      <Pause className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Play className="w-4 h-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => openEditForm(bill)}
                    aria-label={`Edit ${bill.name}`}
                    className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Pencil className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleDelete(bill)}
                    aria-label={`Delete ${bill.name}`}
                    className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-rose-700 dark:text-slate-400 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
