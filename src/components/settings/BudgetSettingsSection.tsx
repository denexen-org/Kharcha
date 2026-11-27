import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Check, Loader2 } from 'lucide-react';
import { getBudgetCycleRange } from '../../utils/dates';
import { formatInr } from '../../utils/money';
import {
  keepInputVisibleOnMobile,
  validateBudgetRupeesInput,
  validateCycleStartDayInput,
} from '../../lib/validation';

interface BudgetSettingsSectionProps {
  todayDate: string;
  monthlyBudgetPaise: number;
  cycleStartDay: number;
  onSaveBudgetAndCycle: (monthlyBudgetPaise: number, cycleStartDay: number) => Promise<void>;
}

const CYCLE_DAY_OPTIONS = Array.from({ length: 28 }, (_, index) => index + 1);

function paiseToInputRupees(paise: number): string {
  const rupees = paise / 100;
  return paise % 100 === 0 ? String(Math.round(rupees)) : rupees.toFixed(2);
}

export function BudgetSettingsSection({
  todayDate,
  monthlyBudgetPaise,
  cycleStartDay,
  onSaveBudgetAndCycle,
}: BudgetSettingsSectionProps) {
  const [budgetText, setBudgetText] = useState(() => paiseToInputRupees(monthlyBudgetPaise));
  const [startDay, setStartDay] = useState<number>(cycleStartDay);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setBudgetText(paiseToInputRupees(monthlyBudgetPaise));
  }, [monthlyBudgetPaise]);

  useEffect(() => {
    setStartDay(cycleStartDay);
  }, [cycleStartDay]);

  const previewCycle = useMemo(
    () => getBudgetCycleRange(todayDate, startDay),
    [todayDate, startDay]
  );

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSavedNotice(false);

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

    setSaving(true);
    try {
      await onSaveBudgetAndCycle(budgetCheck.paise, cycleCheck.day);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2500);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save budget settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      aria-label="Budget and cycle settings"
      className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4"
    >
      <div>
        <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
          Budget &amp; cycle
        </h2>
        <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
          Set your monthly spending target and the day of the month your budget resets.
        </p>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div className="space-y-1.5">
            <label
              htmlFor="settings-monthly-budget"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Monthly budget (₹)
            </label>
            <input
              id="settings-monthly-budget"
              type="number"
              inputMode="decimal"
              min="0"
              max="1000000"
              step="1"
              value={budgetText}
              onFocus={(event) => keepInputVisibleOnMobile(event.currentTarget)}
              onChange={(event) => {
                setBudgetText(event.target.value);
                if (error) setError(null);
                if (savedNotice) setSavedNotice(false);
              }}
              placeholder="e.g. 8180"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-base tabular-nums text-slate-900 dark:text-slate-50 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 focus:ring-2 focus:ring-teal-600/20"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="settings-cycle-start-day"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Cycle start day (1–28)
            </label>
            <select
              id="settings-cycle-start-day"
              value={startDay}
              onFocus={(event) => keepInputVisibleOnMobile(event.currentTarget)}
              onChange={(event) => {
                setStartDay(Number(event.target.value));
                if (error) setError(null);
                if (savedNotice) setSavedNotice(false);
              }}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-medium tabular-nums text-slate-900 dark:text-slate-50 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 focus:ring-2 focus:ring-teal-600/20 cursor-pointer"
            >
              {CYCLE_DAY_OPTIONS.map((day) => (
                <option
                  key={day}
                  value={day}
                  className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  Day {day}
                </option>
              ))}
            </select>
          </div>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
          Active cycle range:{' '}
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            {previewCycle.label}
          </span>{' '}
          ({previewCycle.startDate} to {previewCycle.endDate})
        </p>

        {error && (
          <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-5 inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 active:scale-[0.98] dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-60 text-white text-sm font-semibold whitespace-nowrap transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
          >
            {saving && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
            <span>{saving ? 'Saving…' : 'Save budget'}</span>
          </button>

          {savedNotice && (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 dark:text-teal-400">
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Saved ({formatInr(monthlyBudgetPaise)})</span>
            </span>
          )}
        </div>
      </form>
    </section>
  );
}
