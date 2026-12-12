import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Loader2, Wallet, X } from 'lucide-react';
import { getBudgetCycleRange } from '../utils/dates';
import {
  keepInputVisibleOnMobile,
  validateBudgetRupeesInput,
  validateCycleStartDayInput,
} from '../lib/validation';

interface FirstRunSetupModalProps {
  todayDate: string;
  initialBudgetPaise: number;
  initialCycleStartDay: number;
  onSave: (monthlyBudgetPaise: number, cycleStartDay: number) => Promise<void>;
  onSkip: () => Promise<void>;
}

const CYCLE_DAY_OPTIONS = Array.from({ length: 28 }, (_, index) => index + 1);

function paiseToInputRupees(paise: number): string {
  const rupees = paise / 100;
  return paise % 100 === 0 ? String(Math.round(rupees)) : rupees.toFixed(2);
}

export function FirstRunSetupModal({
  todayDate,
  initialBudgetPaise,
  initialCycleStartDay,
  onSave,
  onSkip,
}: FirstRunSetupModalProps) {
  const [budgetText, setBudgetText] = useState(() => paiseToInputRupees(initialBudgetPaise));
  const [startDay, setStartDay] = useState<number>(initialCycleStartDay);
  const [busyAction, setBusyAction] = useState<'save' | 'skip' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const previewCycle = useMemo(
    () => getBudgetCycleRange(todayDate, startDay),
    [todayDate, startDay]
  );

  const handleSkip = useCallback(async () => {
    if (busyAction !== null) return;
    setError(null);
    setBusyAction('skip');
    try {
      await onSkip();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not dismiss setup right now.');
      setBusyAction(null);
    }
  }, [busyAction, onSkip]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && busyAction === null) {
        void handleSkip();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [busyAction, handleSkip]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const budgetCheck = validateBudgetRupeesInput(budgetText);
    if (!budgetCheck.ok) {
      setError(budgetCheck.error);
      return;
    }

    const cycleCheck = validateCycleStartDayInput(startDay);
    if (!cycleCheck.ok) {
      setError(cycleCheck.error);
      return;
    }

    setBusyAction('save');
    try {
      await onSave(budgetCheck.paise, cycleCheck.day);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save your setup right now.');
      setBusyAction(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-[2px] p-0 sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="first-run-setup-title"
        aria-describedby="first-run-setup-desc"
        data-testid="first-run-setup-modal"
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 shadow-xl max-h-[92dvh] flex flex-col overflow-hidden"
      >
        <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
          <span className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" aria-hidden="true" />
        </div>

        <div className="px-5 pt-4 sm:pt-6 pb-4 border-b border-slate-100 dark:border-slate-800 space-y-2 shrink-0">
          <div className="flex items-start justify-between gap-2">
            <div className="w-10 h-10 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400 flex items-center justify-center">
              <Wallet className="w-5 h-5" aria-hidden="true" />
            </div>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleSkip()}
              aria-label="Close setup"
              className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
          <h2
            id="first-run-setup-title"
            className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50"
          >
            Set up your monthly budget
          </h2>
          <p
            id="first-run-setup-desc"
            className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed"
          >
            Tell Kharcha your monthly spending target and the day your budget resets. You can change this anytime in Settings.
          </p>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} noValidate className="flex flex-col min-h-0 flex-1">
          <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="first-run-budget"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Monthly budget (₹)
            </label>
            <input
              id="first-run-budget"
              type="number"
              inputMode="decimal"
              min="0"
              max="1000000"
              step="1"
              autoFocus
              value={budgetText}
              onFocus={(e) => keepInputVisibleOnMobile(e.currentTarget)}
              onChange={(event) => {
                setBudgetText(event.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g. 8180"
              aria-describedby="first-run-budget-hint"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-base tabular-nums text-slate-900 dark:text-slate-50 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 focus:ring-2 focus:ring-teal-600/20"
            />
            <p id="first-run-budget-hint" className="text-xs text-slate-600 dark:text-slate-400">
              Leave 0 if you prefer not to track a monthly cap yet (max ₹10,00,000).
            </p>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="first-run-cycle-day"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Cycle start day (1–28)
            </label>
            <select
              id="first-run-cycle-day"
              value={startDay}
              onFocus={(e) => keepInputVisibleOnMobile(e.currentTarget)}
              onChange={(event) => {
                setStartDay(Number(event.target.value));
                if (error) setError(null);
              }}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-medium tabular-nums text-slate-900 dark:text-slate-50 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 focus:ring-2 focus:ring-teal-600/20 cursor-pointer"
            >
              {CYCLE_DAY_OPTIONS.map((day) => (
                <option
                  key={day}
                  value={day}
                  className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  Day {day} of each month
                </option>
              ))}
            </select>
            <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
              Current cycle:{' '}
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {previewCycle.label}
              </span>{' '}
              ({previewCycle.startDate} to {previewCycle.endDate})
            </p>
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">
              {error}
            </p>
          )}

          </div>

          <div className="shrink-0 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 pt-3 pb-[max(0.875rem,env(safe-area-inset-bottom))] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleSkip()}
              className="min-h-[44px] px-4 inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-60 text-sm font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
            >
              {busyAction === 'skip' && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              <span>Skip for now</span>
            </button>
            <button
              type="submit"
              disabled={busyAction !== null}
              className="min-h-[44px] px-5 inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 active:scale-[0.98] dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-60 text-white text-sm font-semibold whitespace-nowrap transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
            >
              {busyAction === 'save' && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              <span>{busyAction === 'save' ? 'Saving…' : 'Save & start'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
