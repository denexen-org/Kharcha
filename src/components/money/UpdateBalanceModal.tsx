import { useEffect, useState, type FormEvent } from 'react';
import { Loader2, Pencil, X } from 'lucide-react';
import type { PotBalanceBreakdown } from '../../lib/moneyPots';
import { keepInputVisibleOnMobile, validateSignedBalanceRupeesInput } from '../../lib/validation';
import { formatInr } from '../../utils/money';

interface UpdateBalanceModalProps {
  potBreakdown: PotBalanceBreakdown;
  todayDate: string;
  onConfirm: (potId: string, newAnchorBalancePaise: number) => Promise<void>;
  onClose: () => void;
}

function paiseToInput(paise: number): string {
  const rupees = paise / 100;
  return paise % 100 === 0 ? String(Math.round(rupees)) : rupees.toFixed(2);
}

export function UpdateBalanceModal({
  potBreakdown,
  todayDate,
  onConfirm,
  onClose,
}: UpdateBalanceModalProps) {
  const [balanceInput, setBalanceInput] = useState(() => paiseToInput(potBreakdown.balancePaise));
  const [error, setError] = useState<string | null>(null);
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
    setError(null);

    const check = validateSignedBalanceRupeesInput(balanceInput);
    if (!check.ok) {
      setError(check.error);
      return;
    }

    setSaving(true);
    try {
      await onConfirm(potBreakdown.pot.id, check.paise);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update balance right now.');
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
        aria-labelledby="update-balance-title"
        data-testid="update-balance-modal"
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 shadow-xl max-h-[90dvh] flex flex-col overflow-hidden"
      >
        <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
          <span className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" aria-hidden="true" />
        </div>

        <div className="px-5 pt-2.5 sm:pt-5 pb-3.5 flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div className="min-w-0">
            <h2
              id="update-balance-title"
              className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50 truncate"
            >
              Update balance
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {potBreakdown.pot.name} · Currently {formatInr(potBreakdown.balancePaise)}
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close update balance sheet"
            className="min-h-[44px] min-w-[44px] -mr-2 inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="flex flex-col min-h-0 flex-1">
          <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="reanchor-balance-input"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
                >
                  Actual balance right now (₹)
                </label>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 dark:text-teal-400">
                  <Pencil className="w-3 h-3" aria-hidden="true" />
                  <span>You set this</span>
                </span>
              </div>
              <input
                id="reanchor-balance-input"
                type="text"
                inputMode="decimal"
                autoFocus
                autoComplete="off"
                value={balanceInput}
                onFocus={(e) => keepInputVisibleOnMobile(e.currentTarget)}
                onChange={(e) => {
                  setBalanceInput(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="e.g. 4250.50"
                aria-invalid={error ? 'true' : 'false'}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-base tabular-nums text-slate-900 dark:text-slate-50 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 focus:ring-2 focus:ring-teal-600/20"
              />
              {error && (
                <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">
                  {error}
                </p>
              )}
            </div>

            <p className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 p-3 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              This sets <strong className="text-slate-800 dark:text-slate-200">{potBreakdown.pot.name}</strong> to your typed balance as of today ({todayDate}). Past expenses and transfers stay untouched and won&apos;t be subtracted again.
            </p>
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
              <span>Save balance</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
