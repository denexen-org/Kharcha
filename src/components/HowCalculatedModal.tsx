import { useEffect } from 'react';
import { Calculator, X } from 'lucide-react';

interface HowCalculatedModalProps {
  onClose: () => void;
}

export function HowCalculatedModal({ onClose }: HowCalculatedModalProps) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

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
        aria-labelledby="how-calculated-title"
        data-testid="how-calculated-modal"
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border-t sm:border border-slate-200 dark:border-slate-800 shadow-xl max-h-[90dvh] flex flex-col overflow-hidden"
      >
        <div className="sm:hidden pt-3 pb-1 flex justify-center shrink-0">
          <span className="w-10 h-1.5 rounded-full bg-slate-300 dark:bg-slate-700" aria-hidden="true" />
        </div>

        <div className="px-5 pt-2.5 sm:pt-5 pb-3.5 flex items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400 flex items-center justify-center shrink-0">
              <Calculator className="w-4 h-4" aria-hidden="true" />
            </div>
            <h2
              id="how-calculated-title"
              className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50 truncate"
            >
              How this is calculated
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close calculation guide"
            className="min-h-[44px] min-w-[44px] -mr-2 inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-4 text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
          <div className="space-y-3">
            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">Cycle budget</h3>
                <span className="text-[11px] font-medium text-teal-700 dark:text-teal-400">You set this</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Your monthly spending limit and cycle start day from Settings.
              </p>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">Spent &amp; Budget left</h3>
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Calculated</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                <strong>Spent</strong> adds up all expenses dated inside the current cycle.{' '}
                <strong>Budget left</strong> = Cycle budget − Spent.
              </p>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">Pot balance</h3>
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Calculated</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                <strong>Anchor balance</strong> + money received + transfers in − transfers out − expenses paid from that pot.
                Counts only items dated after the anchor date, plus same-day items added after you set the balance. Future-dated expenses are ignored until their date.
              </p>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">
                  Remaining balance &amp; Set aside
                </h3>
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Calculated</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                <strong>Remaining balance</strong> is the sum of active <strong>Spendable</strong> pots (such as Main account and Cash).{' '}
                <strong>Set aside</strong> is the sum of non-spendable pots (such as Savings) and is never counted in Remaining balance. Archived pots are excluded.
              </p>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 p-3.5 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">Safe to spend / day</h3>
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">Calculated</span>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                When no money pots are set up: <strong>Budget left ÷ Days left</strong>.
                When pots exist: <strong>max(0, min(Budget left, Remaining balance)) ÷ Days left</strong>. If your balance is lower than your budget left, we show &ldquo;Limited by your balance&rdquo;.
              </p>
            </div>

            <div className="rounded-xl border border-teal-200/80 dark:border-teal-800/80 bg-teal-50/50 dark:bg-teal-950/30 p-3.5 space-y-1">
              <h3 className="text-xs font-semibold text-teal-900 dark:text-teal-200">
                No double counting
              </h3>
              <p className="text-xs text-teal-900/90 dark:text-teal-200/90">
                Transfers between pots (like ATM withdrawals) never count as expenses and never change Spent. Using &ldquo;Update balance&rdquo; re-anchors a pot from today without editing past history.
              </p>
            </div>
          </div>
        </div>

        <div className="shrink-0 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-3 pb-[max(0.875rem,env(safe-area-inset-bottom))]">
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[44px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
