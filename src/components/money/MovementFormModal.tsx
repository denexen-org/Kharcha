import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, ArrowRightLeft, Loader2, PlusCircle, X } from 'lucide-react';
import { MAX_NOTE_LENGTH, type MoneyPot, type MovementType } from '../../types/models';
import {
  isDateMoreThanOneDayInFuture,
  isValidIsoDate,
  keepInputVisibleOnMobile,
  validatePositiveRupeesInput,
} from '../../lib/validation';

interface MovementFormModalProps {
  mode: MovementType;
  todayDate: string;
  activePots: MoneyPot[];
  defaultPotId: string | null;
  onSubmit: (input: {
    type: MovementType;
    fromPotId?: string;
    toPotId: string;
    amountPaise: number;
    date: string;
    note?: string;
  }) => Promise<void>;
  onClose: () => void;
}

export function MovementFormModal({
  mode,
  todayDate,
  activePots,
  defaultPotId,
  onSubmit,
  onClose,
}: MovementFormModalProps) {
  const initialFrom = defaultPotId ?? activePots[0]?.id ?? '';
  const initialTo =
    mode === 'transfer'
      ? (activePots.find((p) => p.id !== initialFrom)?.id ?? activePots[0]?.id ?? '')
      : initialFrom;

  const [fromPotId, setFromPotId] = useState<string>(initialFrom);
  const [toPotId, setToPotId] = useState<string>(initialTo);
  const [amountInput, setAmountInput] = useState<string>('');
  const [dateInput, setDateInput] = useState<string>(todayDate);
  const [noteInput, setNoteInput] = useState<string>('');
  const [potError, setPotError] = useState<string | null>(null);
  const [amountError, setAmountError] = useState<string | null>(null);
  const [dateError, setDateError] = useState<string | null>(null);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, saving]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPotError(null);
    setAmountError(null);
    setDateError(null);
    setNoteError(null);
    setSubmitError(null);

    let hasError = false;

    if (!toPotId) {
      setPotError('Please select a destination pot.');
      hasError = true;
    } else if (mode === 'transfer') {
      if (!fromPotId) {
        setPotError('Please select a source pot.');
        hasError = true;
      } else if (fromPotId === toPotId) {
        setPotError('Choose two different pots to transfer between.');
        hasError = true;
      }
    }

    const amountCheck = validatePositiveRupeesInput(amountInput);
    if (!amountCheck.ok) {
      setAmountError(amountCheck.error);
      hasError = true;
    }

    if (!isValidIsoDate(dateInput)) {
      setDateError('Please choose a valid calendar date.');
      hasError = true;
    }

    const trimmedNote = noteInput.trim();
    if (Array.from(trimmedNote).length > MAX_NOTE_LENGTH) {
      setNoteError(`Keep notes under ${MAX_NOTE_LENGTH} characters.`);
      hasError = true;
    }

    if (hasError || !amountCheck.ok) return;

    setSaving(true);
    try {
      await onSubmit({
        type: mode,
        fromPotId: mode === 'transfer' ? fromPotId : undefined,
        toPotId,
        amountPaise: amountCheck.paise,
        date: dateInput,
        note: trimmedNote || undefined,
      });
      onClose();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not save movement right now.');
      setSaving(false);
    }
  };

  const isFutureDateWarning = isDateMoreThanOneDayInFuture(dateInput, todayDate);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-[2px] p-0 sm:p-4"
      onClick={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="movement-form-title"
        data-testid="movement-form-modal"
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 shadow-xl max-h-[92dvh] flex flex-col overflow-hidden"
      >
        <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
          <span className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" aria-hidden="true" />
        </div>

        <div className="px-5 pt-2.5 sm:pt-5 pb-3.5 flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400 flex items-center justify-center shrink-0">
              {mode === 'transfer' ? (
                <ArrowRightLeft className="w-4 h-4" aria-hidden="true" />
              ) : (
                <PlusCircle className="w-4 h-4" aria-hidden="true" />
              )}
            </div>
            <h2
              id="movement-form-title"
              className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50 truncate"
            >
              {mode === 'transfer' ? 'Move money (Transfer)' : 'Add money received'}
            </h2>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close movement form"
            className="min-h-[44px] min-w-[44px] -mr-2 inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="flex flex-col min-h-0 flex-1">
          <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-4">
            {mode === 'transfer' && (
              <div className="space-y-1.5">
                <label
                  htmlFor="movement-from-pot"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  From pot <span className="text-rose-600 dark:text-rose-400" aria-hidden="true">*</span>
                </label>
                <select
                  id="movement-from-pot"
                  value={fromPotId}
                  onFocus={(e) => keepInputVisibleOnMobile(e.currentTarget)}
                  onChange={(e) => {
                    setFromPotId(e.target.value);
                    if (potError) setPotError(null);
                  }}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-medium text-slate-900 dark:text-slate-50 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 cursor-pointer"
                >
                  {activePots.map((pot) => (
                    <option key={pot.id} value={pot.id} className="bg-white dark:bg-slate-900">
                      {pot.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="movement-to-pot"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                {mode === 'transfer' ? 'To pot' : 'Add to pot'}{' '}
                <span className="text-rose-600 dark:text-rose-400" aria-hidden="true">*</span>
              </label>
              <select
                id="movement-to-pot"
                value={toPotId}
                onFocus={(e) => keepInputVisibleOnMobile(e.currentTarget)}
                onChange={(e) => {
                  setToPotId(e.target.value);
                  if (potError) setPotError(null);
                }}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-medium text-slate-900 dark:text-slate-50 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 cursor-pointer"
              >
                {activePots.map((pot) => (
                  <option key={pot.id} value={pot.id} className="bg-white dark:bg-slate-900">
                    {pot.name}
                  </option>
                ))}
              </select>
              {potError && (
                <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">
                  {potError}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="space-y-1.5">
                <label
                  htmlFor="movement-amount"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Amount (₹) <span className="text-rose-600 dark:text-rose-400" aria-hidden="true">*</span>
                </label>
                <input
                  id="movement-amount"
                  type="text"
                  inputMode="decimal"
                  autoFocus
                  autoComplete="off"
                  value={amountInput}
                  onFocus={(e) => keepInputVisibleOnMobile(e.currentTarget)}
                  onChange={(e) => {
                    setAmountInput(e.target.value);
                    if (amountError) setAmountError(null);
                  }}
                  placeholder="e.g. 1000"
                  aria-invalid={amountError ? 'true' : 'false'}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-base tabular-nums text-slate-900 dark:text-slate-50 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 focus:ring-2 focus:ring-teal-600/20"
                />
                {amountError && (
                  <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">
                    {amountError}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="movement-date"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Date
                </label>
                <input
                  id="movement-date"
                  type="date"
                  value={dateInput}
                  onFocus={(e) => keepInputVisibleOnMobile(e.currentTarget)}
                  onChange={(e) => {
                    setDateInput(e.target.value);
                    if (dateError) setDateError(null);
                  }}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-medium tabular-nums text-slate-900 dark:text-slate-50 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
                />
                {dateError && (
                  <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">
                    {dateError}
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

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="movement-note"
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
                id="movement-note"
                type="text"
                autoComplete="off"
                value={noteInput}
                onFocus={(e) => keepInputVisibleOnMobile(e.currentTarget)}
                onChange={(e) => {
                  setNoteInput(e.target.value);
                  if (noteError) setNoteError(null);
                }}
                placeholder={
                  mode === 'transfer'
                    ? 'e.g. ATM withdrawal, moved to savings'
                    : 'e.g. Monthly allowance, refund'
                }
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-base text-slate-900 dark:text-slate-50 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 focus:ring-2 focus:ring-teal-600/20"
              />
              {noteError && (
                <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">
                  {noteError}
                </p>
              )}
            </div>

            {mode === 'transfer' && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Transfers change the two pots and never count as an expense or affect Spent.
              </p>
            )}

            {submitError && (
              <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">
                {submitError}
              </p>
            )}
          </div>

          <div className="shrink-0 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] flex items-center gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="flex-1 min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 min-h-[44px] px-4 inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-60 text-white text-sm font-semibold"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              <span>{mode === 'transfer' ? 'Save transfer' : 'Add money'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
