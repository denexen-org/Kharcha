import { useEffect, useState, type FormEvent } from 'react';
import { Loader2, X } from 'lucide-react';
import { MAX_POT_NAME_LENGTH, type MoneyPot, type PotKind } from '../../types/models';
import { getDefaultSpendableForKind } from '../../lib/moneyPots';
import { keepInputVisibleOnMobile, validateSignedBalanceRupeesInput } from '../../lib/validation';

interface PotFormModalProps {
  mode: 'create' | 'edit';
  initialPot?: MoneyPot;
  onSubmitCreate?: (input: {
    name: string;
    kind: PotKind;
    spendable: boolean;
    anchorBalancePaise: number;
  }) => Promise<void>;
  onSubmitEdit?: (
    potId: string,
    patch: { name: string; kind: PotKind; spendable: boolean }
  ) => Promise<void>;
  onClose: () => void;
}

const POT_KIND_OPTIONS: { value: PotKind; label: string }[] = [
  { value: 'account', label: 'Bank / UPI account' },
  { value: 'cash', label: 'Cash' },
  { value: 'savings', label: 'Savings' },
  { value: 'other', label: 'Other' },
];

export function PotFormModal({
  mode,
  initialPot,
  onSubmitCreate,
  onSubmitEdit,
  onClose,
}: PotFormModalProps) {
  const [name, setName] = useState(initialPot?.name ?? '');
  const [kind, setKind] = useState<PotKind>(initialPot?.kind ?? 'account');
  const [spendable, setSpendable] = useState<boolean>(
    initialPot ? initialPot.spendable : getDefaultSpendableForKind('account')
  );
  const [spendableTouched, setSpendableTouched] = useState<boolean>(mode === 'edit');
  const [balanceInput, setBalanceInput] = useState<string>('0');
  const [nameError, setNameError] = useState<string | null>(null);
  const [balanceError, setBalanceError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, saving]);

  const handleKindChange = (nextKind: PotKind) => {
    setKind(nextKind);
    if (!spendableTouched) {
      setSpendable(getDefaultSpendableForKind(nextKind));
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setNameError(null);
    setBalanceError(null);
    setSubmitError(null);

    const trimmedName = name.trim();
    if (!trimmedName) {
      setNameError('Please enter a name for this pot.');
      return;
    }
    if (Array.from(trimmedName).length > MAX_POT_NAME_LENGTH) {
      setNameError(`Keep pot names under ${MAX_POT_NAME_LENGTH} characters.`);
      return;
    }

    if (mode === 'create') {
      const balanceCheck = validateSignedBalanceRupeesInput(balanceInput);
      if (!balanceCheck.ok) {
        setBalanceError(balanceCheck.error);
        return;
      }

      if (!onSubmitCreate) return;
      setSaving(true);
      try {
        await onSubmitCreate({
          name: trimmedName,
          kind,
          spendable,
          anchorBalancePaise: balanceCheck.paise,
        });
        onClose();
      } catch (err) {
        setSubmitError(err instanceof Error ? err.message : 'Could not save pot right now.');
        setSaving(false);
      }
      return;
    }

    if (!initialPot || !onSubmitEdit) return;
    setSaving(true);
    try {
      await onSubmitEdit(initialPot.id, {
        name: trimmedName,
        kind,
        spendable,
      });
      onClose();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Could not update pot right now.');
      setSaving(false);
    }
  };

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
        aria-labelledby="pot-form-title"
        data-testid="pot-form-modal"
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 shadow-xl max-h-[92dvh] flex flex-col overflow-hidden"
      >
        <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
          <span className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" aria-hidden="true" />
        </div>

        <div className="px-5 pt-2.5 sm:pt-5 pb-3.5 flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <h2 id="pot-form-title" className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50">
            {mode === 'create' ? 'Add money pot' : 'Edit pot'}
          </h2>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close pot form"
            className="min-h-[44px] min-w-[44px] -mr-2 inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="flex flex-col min-h-0 flex-1">
          <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-4">
            <div className="space-y-1.5">
              <label htmlFor="pot-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Pot name <span className="text-rose-600 dark:text-rose-400" aria-hidden="true">*</span>
              </label>
              <input
                id="pot-name"
                type="text"
                autoFocus
                autoComplete="off"
                value={name}
                onFocus={(e) => keepInputVisibleOnMobile(e.currentTarget)}
                onChange={(e) => {
                  setName(e.target.value);
                  if (nameError) setNameError(null);
                }}
                placeholder="e.g. Cash wallet, SBI Savings, Paytm"
                aria-invalid={nameError ? 'true' : 'false'}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-base text-slate-900 dark:text-slate-50 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 focus:ring-2 focus:ring-teal-600/20"
              />
              {nameError && (
                <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">
                  {nameError}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="pot-kind" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Kind
              </label>
              <select
                id="pot-kind"
                value={kind}
                onFocus={(e) => keepInputVisibleOnMobile(e.currentTarget)}
                onChange={(e) => handleKindChange(e.target.value as PotKind)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-medium text-slate-900 dark:text-slate-50 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 cursor-pointer"
              >
                {POT_KIND_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value} className="bg-white dark:bg-slate-900">
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {mode === 'create' && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="pot-balance" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Current balance (₹) <span className="text-rose-600 dark:text-rose-400" aria-hidden="true">*</span>
                  </label>
                  <span className="text-[11px] font-medium text-teal-700 dark:text-teal-400">
                    You set this
                  </span>
                </div>
                <input
                  id="pot-balance"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={balanceInput}
                  onFocus={(e) => keepInputVisibleOnMobile(e.currentTarget)}
                  onChange={(e) => {
                    setBalanceInput(e.target.value);
                    if (balanceError) setBalanceError(null);
                  }}
                  placeholder="e.g. 2500"
                  aria-invalid={balanceError ? 'true' : 'false'}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-base tabular-nums text-slate-900 dark:text-slate-50 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 focus:ring-2 focus:ring-teal-600/20"
                />
                {balanceError ? (
                  <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">
                    {balanceError}
                  </p>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Anchored from today. Earlier expenses won&apos;t be subtracted again.
                  </p>
                )}
              </div>
            )}

            <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 cursor-pointer min-h-[44px]">
              <input
                type="checkbox"
                checked={spendable}
                onChange={(e) => {
                  setSpendable(e.target.checked);
                  setSpendableTouched(true);
                }}
                className="mt-1 h-4 w-4 rounded accent-teal-700 shrink-0"
              />
              <span className="space-y-0.5 text-xs">
                <span className="block font-semibold text-slate-900 dark:text-slate-100">
                  Spendable (include in Remaining balance)
                </span>
                <span className="block text-slate-600 dark:text-slate-400">
                  Turn off for savings or emergency funds to track them separately under Set aside.
                </span>
              </span>
            </label>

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
              <span>{mode === 'create' ? 'Add pot' : 'Save changes'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
