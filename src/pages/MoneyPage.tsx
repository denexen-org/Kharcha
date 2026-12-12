import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  ArchiveRestore,
  ArrowDownLeft,
  ArrowRightLeft,
  Banknote,
  ChevronDown,
  ChevronUp,
  Info,
  Landmark,
  Loader2,
  MoreVertical,
  Pencil,
  PiggyBank,
  Plus,
  RotateCcw,
  Trash2,
  Wallet,
} from 'lucide-react';
import type { MoneyMovement, MoneyPot, MovementType, PotKind } from '../types/models';
import type { CombinedBudgetAndMoneyMetrics, MoneyOverview, PotBalanceBreakdown } from '../lib/moneyPots';
import { formatCompactDateLabel, formatDisplayDate } from '../utils/dates';
import { formatInr } from '../utils/money';
import { keepInputVisibleOnMobile, validateSignedBalanceRupeesInput } from '../lib/validation';
import { PotFormModal } from '../components/money/PotFormModal';
import { UpdateBalanceModal } from '../components/money/UpdateBalanceModal';
import { MovementFormModal } from '../components/money/MovementFormModal';
import { useSheetBackNavigation } from '../hooks/useSheetBackNavigation';

interface MoneyPageProps {
  todayDate: string;
  pots: MoneyPot[];
  loadingPots: boolean;
  potsError: string | null;
  onRetryPots: () => void;
  movements: MoneyMovement[];
  loadingMovements: boolean;
  movementsError: string | null;
  onRetryMovements: () => void;
  moneyOverview: MoneyOverview;
  budgetMetrics: CombinedBudgetAndMoneyMetrics;
  onSetupInitialPots: (
    presets: Array<{
      name: string;
      kind: PotKind;
      spendable: boolean;
      anchorBalancePaise: number;
      isDefault?: boolean;
    }>
  ) => Promise<void>;
  onCreatePot: (input: {
    name: string;
    kind: PotKind;
    spendable: boolean;
    anchorBalancePaise: number;
  }) => Promise<void>;
  onReanchorPot: (potId: string, newAnchorBalancePaise: number) => Promise<void>;
  onEditPot: (
    potId: string,
    patch: { name: string; kind: PotKind; spendable: boolean }
  ) => Promise<void>;
  onToggleArchivePot: (potId: string, archived: boolean) => Promise<void>;
  onCreateMovement: (input: {
    type: MovementType;
    fromPotId?: string;
    toPotId: string;
    amountPaise: number;
    date: string;
    note?: string;
  }) => Promise<void>;
  onDeleteMovement: (movement: MoneyMovement) => void;
  onOpenHowCalculated: () => void;
}

function getPotKindIcon(kind: PotKind) {
  switch (kind) {
    case 'account':
      return Landmark;
    case 'cash':
      return Banknote;
    case 'savings':
      return PiggyBank;
    default:
      return Wallet;
  }
}

export function MoneyPage({
  todayDate,
  pots,
  loadingPots,
  potsError,
  onRetryPots,
  movements,
  loadingMovements,
  movementsError,
  onRetryMovements,
  moneyOverview,
  budgetMetrics,
  onSetupInitialPots,
  onCreatePot,
  onReanchorPot,
  onEditPot,
  onToggleArchivePot,
  onCreateMovement,
  onDeleteMovement,
  onOpenHowCalculated,
}: MoneyPageProps) {
  // First-run setup card state (when pots.length === 0)
  const [mainBalanceText, setMainBalanceText] = useState('');
  const [includeCash, setIncludeCash] = useState(false);
  const [cashBalanceText, setCashBalanceText] = useState('0');
  const [includeSavings, setIncludeSavings] = useState(false);
  const [savingsBalanceText, setSavingsBalanceText] = useState('0');
  const [setupError, setSetupError] = useState<string | null>(null);
  const [settingUp, setSettingUp] = useState(false);

  // Active screen modals & menus
  const [potModalState, setPotModalState] = useState<
    | { mode: 'create' }
    | { mode: 'edit'; pot: MoneyPot }
    | null
  >(null);
  const [reanchorTarget, setReanchorTarget] = useState<PotBalanceBreakdown | null>(null);
  const [movementModalMode, setMovementModalMode] = useState<MovementType | null>(null);
  const [openMenuPotId, setOpenMenuPotId] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  const hasMoneyModalOpen = Boolean(potModalState || reanchorTarget || movementModalMode);
  useSheetBackNavigation(hasMoneyModalOpen, () => {
    if (potModalState) setPotModalState(null);
    else if (reanchorTarget) setReanchorTarget(null);
    else if (movementModalMode) setMovementModalMode(null);
  });

  useEffect(() => {
    if (!openMenuPotId) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(event.target as Node)) {
        setOpenMenuPotId(null);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenMenuPotId(null);
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuPotId]);

  const potNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const pot of pots) {
      map.set(pot.id, pot.name);
    }
    return map;
  }, [pots]);

  const activePots = useMemo(
    () => moneyOverview.activePotBalances.map((row) => row.pot),
    [moneyOverview.activePotBalances]
  );

  const recentMovements = useMemo(() => movements.slice(0, 30), [movements]);

  const handleFirstRunSetupSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSetupError(null);

    const mainCheck = validateSignedBalanceRupeesInput(mainBalanceText);
    if (!mainCheck.ok) {
      setSetupError(`Main account: ${mainCheck.error}`);
      return;
    }

    const toCreate: Array<{
      name: string;
      kind: PotKind;
      spendable: boolean;
      anchorBalancePaise: number;
      isDefault?: boolean;
    }> = [
      {
        name: 'Main account',
        kind: 'account',
        spendable: true,
        anchorBalancePaise: mainCheck.paise,
        isDefault: true,
      },
    ];

    if (includeCash) {
      const cashCheck = validateSignedBalanceRupeesInput(cashBalanceText);
      if (!cashCheck.ok) {
        setSetupError(`Cash: ${cashCheck.error}`);
        return;
      }
      toCreate.push({
        name: 'Cash',
        kind: 'cash',
        spendable: true,
        anchorBalancePaise: cashCheck.paise,
      });
    }

    if (includeSavings) {
      const savingsCheck = validateSignedBalanceRupeesInput(savingsBalanceText);
      if (!savingsCheck.ok) {
        setSetupError(`Savings: ${savingsCheck.error}`);
        return;
      }
      toCreate.push({
        name: 'Savings',
        kind: 'savings',
        spendable: false,
        anchorBalancePaise: savingsCheck.paise,
      });
    }

    setSettingUp(true);
    try {
      await onSetupInitialPots(toCreate);
    } catch (err) {
      setSetupError(err instanceof Error ? err.message : 'Could not set up your pots right now.');
    } finally {
      setSettingUp(false);
    }
  };

  const handleArchiveToggle = async (pot: MoneyPot, archived: boolean) => {
    setOpenMenuPotId(null);
    setActionError(null);
    try {
      await onToggleArchivePot(pot.id, archived);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not update pot right now.');
    }
  };

  const isFirstRun = !loadingPots && !potsError && pots.length === 0;
  const isNegativeRemaining = moneyOverview.remainingBalancePaise < 0;

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50">
            Money
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Real balances across your main account, cash, and savings.
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenHowCalculated}
          aria-label="How this is calculated"
          className="min-h-[44px] px-3 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-teal-600 dark:hover:border-teal-400 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
        >
          <Info className="w-4 h-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
          <span>How it works</span>
        </button>
      </div>

      {/* Loading state */}
      {loadingPots && pots.length === 0 && (
        <div
          role="status"
          className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 flex items-center justify-center gap-2.5 text-sm text-slate-600 dark:text-slate-400"
        >
          <Loader2 className="w-4 h-4 animate-spin text-teal-700 dark:text-teal-400" aria-hidden="true" />
          <span>Loading your money pots…</span>
        </div>
      )}

      {/* Pots error state */}
      {potsError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 flex flex-wrap items-center justify-between gap-2.5"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <AlertCircle className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-xs font-medium text-rose-800 dark:text-rose-200">{potsError}</p>
          </div>
          <button
            type="button"
            onClick={onRetryPots}
            className="min-h-[44px] px-3 inline-flex items-center gap-1.5 rounded-xl border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-900 text-xs font-semibold text-rose-800 dark:text-rose-200"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* First-run state with no pots */}
      {isFirstRun && (
        <section
          aria-label="Set up your money"
          data-testid="setup-money-card"
          className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5"
        >
          <div className="space-y-2">
            <div className="w-11 h-11 rounded-2xl bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400 flex items-center justify-center">
              <Wallet className="w-5 h-5" aria-hidden="true" />
            </div>
            <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-50">
              Set up your money
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Enter what you currently have in your Main account (and optionally Cash or Savings). Your existing expenses stay untouched — nothing changes until you save.
            </p>
          </div>

          <form onSubmit={(e) => void handleFirstRunSetupSubmit(e)} noValidate className="space-y-4">
            {/* Preset 1: Main account (default, always included) */}
            <div className="rounded-xl border border-teal-200 dark:border-teal-800/80 bg-teal-50/40 dark:bg-teal-950/20 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Landmark className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Main account
                  </span>
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-teal-100 dark:bg-teal-900/60 text-teal-800 dark:text-teal-300">
                    Spendable · Default
                  </span>
                </div>
              </div>
              <div className="space-y-1">
                <label
                  htmlFor="setup-main-balance"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Current balance right now (₹)
                </label>
                <input
                  id="setup-main-balance"
                  type="text"
                  inputMode="decimal"
                  autoComplete="off"
                  value={mainBalanceText}
                  onFocus={(e) => keepInputVisibleOnMobile(e.currentTarget)}
                  onChange={(e) => {
                    setMainBalanceText(e.target.value);
                    if (setupError) setSetupError(null);
                  }}
                  placeholder="e.g. 6500"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-base tabular-nums text-slate-900 dark:text-slate-50 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 focus:ring-2 focus:ring-teal-600/20"
                />
              </div>
            </div>

            {/* Preset 2: Cash (optional) */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 p-4 space-y-2.5">
              <label className="flex items-center justify-between gap-3 cursor-pointer min-h-[32px]">
                <span className="flex items-center gap-2.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={includeCash}
                    onChange={(e) => setIncludeCash(e.target.checked)}
                    className="h-4 w-4 rounded accent-teal-700 shrink-0"
                  />
                  <Banknote className="w-4 h-4 text-slate-600 dark:text-slate-400 shrink-0" aria-hidden="true" />
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">Cash</span>
                </span>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 shrink-0">
                  Spendable
                </span>
              </label>

              {includeCash && (
                <div className="space-y-1 pt-1">
                  <label
                    htmlFor="setup-cash-balance"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Cash in hand (₹)
                  </label>
                  <input
                    id="setup-cash-balance"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={cashBalanceText}
                    onFocus={(e) => keepInputVisibleOnMobile(e.currentTarget)}
                    onChange={(e) => {
                      setCashBalanceText(e.target.value);
                      if (setupError) setSetupError(null);
                    }}
                    placeholder="e.g. 500"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-base tabular-nums text-slate-900 dark:text-slate-50 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
                  />
                </div>
              )}
            </div>

            {/* Preset 3: Savings (optional, non-spendable) */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 p-4 space-y-2.5">
              <label className="flex items-center justify-between gap-3 cursor-pointer min-h-[32px]">
                <span className="flex items-center gap-2.5 min-w-0">
                  <input
                    type="checkbox"
                    checked={includeSavings}
                    onChange={(e) => setIncludeSavings(e.target.checked)}
                    className="h-4 w-4 rounded accent-teal-700 shrink-0"
                  />
                  <PiggyBank className="w-4 h-4 text-slate-600 dark:text-slate-400 shrink-0" aria-hidden="true" />
                  <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">Savings</span>
                </span>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-md border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 shrink-0">
                  Set aside
                </span>
              </label>

              {includeSavings && (
                <div className="space-y-1 pt-1">
                  <label
                    htmlFor="setup-savings-balance"
                    className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                  >
                    Savings balance (₹)
                  </label>
                  <input
                    id="setup-savings-balance"
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    value={savingsBalanceText}
                    onFocus={(e) => keepInputVisibleOnMobile(e.currentTarget)}
                    onChange={(e) => {
                      setSavingsBalanceText(e.target.value);
                      if (setupError) setSetupError(null);
                    }}
                    placeholder="e.g. 10000"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-base tabular-nums text-slate-900 dark:text-slate-50 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
                  />
                </div>
              )}
            </div>

            {setupError && (
              <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">
                {setupError}
              </p>
            )}

            <button
              type="submit"
              disabled={settingUp}
              data-testid="setup-money-submit"
              className="w-full min-h-[44px] px-4 inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 active:scale-[0.99] dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-60 text-white text-sm font-semibold transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
            >
              {settingUp && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              <span>{settingUp ? 'Setting up…' : 'Save & start tracking'}</span>
            </button>
          </form>
        </section>
      )}

      {/* Active Money View (when at least one pot exists, active or archived) */}
      {!isFirstRun && pots.length > 0 && (
        <>
          {/* Headline Summary Card */}
          <section
            aria-label="Balance summary"
            data-testid="money-summary-card"
            className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Remaining balance · Calculated
                </p>
                <p
                  data-testid="money-remaining-balance"
                  className={`mt-1 text-3xl sm:text-4xl font-bold tracking-tight tabular-nums ${
                    isNegativeRemaining
                      ? 'text-rose-700 dark:text-rose-400'
                      : 'text-slate-900 dark:text-slate-50'
                  }`}
                >
                  {formatInr(moneyOverview.remainingBalancePaise)}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  Sum of active spendable pots
                </p>
              </div>

              <div className="min-w-0 sm:border-l sm:border-slate-100 sm:dark:border-slate-800 sm:pl-5 flex flex-col justify-center">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Set aside · Calculated
                </p>
                <p
                  data-testid="money-set-aside"
                  className={`mt-1 text-xl sm:text-2xl font-bold tracking-tight tabular-nums ${
                    moneyOverview.setAsidePaise < 0
                      ? 'text-rose-700 dark:text-rose-400'
                      : 'text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {formatInr(moneyOverview.setAsidePaise)}
                </p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Non-spendable pots (excluded from remaining balance)
                </p>
              </div>
            </div>

            {budgetMetrics.isShortfall && budgetMetrics.shortfallPaise > 0 && (
              <div
                role="status"
                className="rounded-xl border border-amber-300 dark:border-amber-700/80 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2.5 flex items-start gap-2 text-xs font-medium text-amber-950 dark:text-amber-100"
              >
                <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Your balance is {formatInr(budgetMetrics.shortfallPaise)} less than your remaining budget
                </span>
              </div>
            )}

            {/* Quick action buttons */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-1">
              <button
                type="button"
                disabled={activePots.length === 0}
                onClick={() => setMovementModalMode('received')}
                data-testid="money-add-received-btn"
                className="min-h-[44px] px-3.5 inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-50 text-white text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
              >
                <ArrowDownLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Add money</span>
              </button>

              <button
                type="button"
                disabled={activePots.length < 2}
                onClick={() => setMovementModalMode('transfer')}
                data-testid="money-transfer-btn"
                title={activePots.length < 2 ? 'Add at least 2 active pots to move money between them' : undefined}
                className="min-h-[44px] px-3.5 inline-flex items-center justify-center gap-1.5 rounded-xl border border-teal-600/50 dark:border-teal-500/60 bg-teal-50/70 dark:bg-teal-950/40 hover:bg-teal-100/80 dark:hover:bg-teal-950/70 disabled:opacity-50 disabled:cursor-not-allowed text-teal-800 dark:text-teal-300 text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
              >
                <ArrowRightLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Move money</span>
              </button>

              <button
                type="button"
                onClick={() => setPotModalState({ mode: 'create' })}
                data-testid="money-add-pot-btn"
                className="col-span-2 sm:col-span-1 min-h-[44px] px-3.5 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-teal-600 dark:hover:border-teal-400 text-slate-800 dark:text-slate-100 text-sm font-semibold whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
              >
                <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Add pot</span>
              </button>
            </div>
          </section>

          {actionError && (
            <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400 px-1">
              {actionError}
            </p>
          )}

          {/* Pots List */}
          <section
            aria-label="Your money pots"
            className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800"
          >
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Pots ({moneyOverview.activePotBalances.length})
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Calculated from anchor
              </span>
            </div>

            {moneyOverview.activePotBalances.length === 0 ? (
              <div className="px-5 py-8 text-center space-y-2">
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  All your pots are archived
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Add a new pot or restore an archived pot below to track balances again.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {moneyOverview.activePotBalances.map((row) => {
                  const Icon = getPotKindIcon(row.pot.kind);
                  const isDefaultPot = row.pot.id === moneyOverview.defaultPotId;
                  const isNeg = row.balancePaise < 0;
                  const isMenuOpen = openMenuPotId === row.pot.id;

                  return (
                    <li
                      key={row.pot.id}
                      data-testid={`pot-row-${row.pot.id}`}
                      className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 flex items-center justify-center shrink-0">
                          <Icon className="w-5 h-5" aria-hidden="true" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {row.pot.name}
                            </span>
                            {isDefaultPot && (
                              <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                                Default
                              </span>
                            )}
                            <span
                              className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                                row.pot.spendable
                                  ? 'border-teal-200 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/50 text-teal-800 dark:text-teal-300'
                                  : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              {row.pot.spendable ? 'Spendable' : 'Set aside'}
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                            Anchored {formatCompactDateLabel(row.pot.anchorDate, todayDate)} at{' '}
                            {formatInr(row.pot.anchorBalancePaise)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <div className="text-right">
                          <p
                            className={`text-sm sm:text-base font-bold tabular-nums ${
                              isNeg
                                ? 'text-rose-700 dark:text-rose-400'
                                : 'text-slate-900 dark:text-slate-50'
                            }`}
                          >
                            {formatInr(row.balancePaise)}
                          </p>
                          <p className="text-[10px] text-slate-500 dark:text-slate-400">Calculated</p>
                        </div>

                        <div className="relative" ref={isMenuOpen ? menuContainerRef : undefined}>
                          <button
                            type="button"
                            onClick={() => setOpenMenuPotId(isMenuOpen ? null : row.pot.id)}
                            aria-label={`Actions for ${row.pot.name}`}
                            aria-expanded={isMenuOpen}
                            aria-haspopup="menu"
                            className="min-h-[44px] min-w-[44px] -mr-2 inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
                          >
                            <MoreVertical className="w-4 h-4" aria-hidden="true" />
                          </button>

                          {isMenuOpen && (
                            <div
                              role="menu"
                              aria-label={`${row.pot.name} options`}
                              className="absolute right-0 top-full mt-1 z-30 w-48 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-lg py-1"
                            >
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setOpenMenuPotId(null);
                                  setReanchorTarget(row);
                                }}
                                className="w-full min-h-[44px] px-3.5 flex items-center gap-2.5 text-left text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
                              >
                                <Pencil className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
                                <span>Update balance</span>
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  setOpenMenuPotId(null);
                                  setPotModalState({ mode: 'edit', pot: row.pot });
                                }}
                                className="w-full min-h-[44px] px-3.5 flex items-center gap-2.5 text-left text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800"
                              >
                                <Wallet className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0" aria-hidden="true" />
                                <span>Edit pot</span>
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => void handleArchiveToggle(row.pot, true)}
                                className="w-full min-h-[44px] px-3.5 flex items-center gap-2.5 text-left text-sm font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                              >
                                <Archive className="w-4 h-4 shrink-0" aria-hidden="true" />
                                <span>Archive</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {/* Archived pots disclosure */}
            {moneyOverview.archivedPots.length > 0 && (
              <div className="border-t border-slate-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setShowArchived((prev) => !prev)}
                  aria-expanded={showArchived}
                  className="w-full min-h-[44px] px-4 sm:px-5 flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200"
                >
                  <span>Archived pots ({moneyOverview.archivedPots.length})</span>
                  {showArchived ? (
                    <ChevronUp className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
                {showArchived && (
                  <ul className="divide-y divide-slate-100 dark:divide-slate-800 bg-slate-50/50 dark:bg-slate-950/30">
                    {moneyOverview.archivedPots.map((pot) => (
                      <li
                        key={pot.id}
                        className="px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-600 dark:text-slate-400 truncate">
                            {pot.name}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-500">
                            Excluded from Remaining balance &amp; Set aside
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleArchiveToggle(pot, false)}
                          className="min-h-[44px] px-3 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-teal-600 whitespace-nowrap shrink-0"
                        >
                          <ArchiveRestore className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Restore</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </section>

          {/* Recent movements (last 30) */}
          <section
            aria-label="Recent money movements"
            className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden"
          >
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Recent movements
              </h2>
              <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Last {recentMovements.length}
              </span>
            </div>

            {movementsError && (
              <div
                role="alert"
                className="m-4 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2"
              >
                <span className="text-xs font-medium text-rose-800 dark:text-rose-200">
                  {movementsError}
                </span>
                <button
                  type="button"
                  onClick={onRetryMovements}
                  className="min-h-[44px] px-3 inline-flex items-center gap-1.5 rounded-xl border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-900 text-xs font-semibold text-rose-800 dark:text-rose-200"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Retry</span>
                </button>
              </div>
            )}

            {loadingMovements && recentMovements.length === 0 ? (
              <div className="p-6 flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin text-teal-700 dark:text-teal-400" aria-hidden="true" />
                <span>Loading movements…</span>
              </div>
            ) : recentMovements.length === 0 ? (
              <div
                data-testid="empty-movements-state"
                className="px-5 py-8 text-center space-y-1.5"
              >
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  No money movements yet
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 max-w-xs mx-auto">
                  Record money received (allowance, refunds) or transfers between pots (like ATM withdrawals) without affecting Spent.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {recentMovements.map((movement) => {
                  const toName = potNameById.get(movement.toPotId) ?? 'Account';
                  const fromName = movement.fromPotId
                    ? (potNameById.get(movement.fromPotId) ?? 'Account')
                    : '';
                  const isTransfer = movement.type === 'transfer';
                  const title = isTransfer ? `${fromName} → ${toName}` : `Received → ${toName}`;

                  return (
                    <li
                      key={movement.id}
                      className="px-4 sm:px-5 py-3 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                            isTransfer
                              ? 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                              : 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-400'
                          }`}
                        >
                          {isTransfer ? (
                            <ArrowRightLeft className="w-4 h-4" aria-hidden="true" />
                          ) : (
                            <ArrowDownLeft className="w-4 h-4" aria-hidden="true" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {title}
                          </p>
                          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 truncate">
                            {formatDisplayDate(movement.date)}
                            {movement.note ? ` · ${movement.note}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`text-sm font-semibold tabular-nums ${
                            isTransfer
                              ? 'text-slate-900 dark:text-slate-100'
                              : 'text-teal-700 dark:text-teal-400'
                          }`}
                        >
                          {isTransfer ? '' : '+'}
                          {formatInr(movement.amountPaise)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onDeleteMovement(movement)}
                          aria-label={`Delete ${title}, ${formatInr(movement.amountPaise)}`}
                          className="min-h-[44px] min-w-[44px] -mr-2 inline-flex items-center justify-center rounded-xl text-slate-400 hover:text-rose-600 dark:text-slate-500 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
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
        </>
      )}

      {/* Modals */}
      {potModalState && (
        <PotFormModal
          mode={potModalState.mode}
          initialPot={potModalState.mode === 'edit' ? potModalState.pot : undefined}
          onSubmitCreate={onCreatePot}
          onSubmitEdit={onEditPot}
          onClose={() => setPotModalState(null)}
        />
      )}

      {reanchorTarget && (
        <UpdateBalanceModal
          potBreakdown={reanchorTarget}
          todayDate={todayDate}
          onConfirm={onReanchorPot}
          onClose={() => setReanchorTarget(null)}
        />
      )}

      {movementModalMode && (
        <MovementFormModal
          mode={movementModalMode}
          todayDate={todayDate}
          activePots={activePots}
          defaultPotId={moneyOverview.defaultPotId}
          onSubmit={onCreateMovement}
          onClose={() => setMovementModalMode(null)}
        />
      )}
    </div>
  );
}
