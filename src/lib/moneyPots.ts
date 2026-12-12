import type { Expense, MoneyMovement, MoneyPot, PotKind } from '../types/models';
import type { BudgetCycleRange } from '../utils/dates';
import { calculateBudgetMetrics, type BudgetMetrics } from './summary';

export interface PotBalanceBreakdown {
  pot: MoneyPot;
  balancePaise: number;
  receivedPaise: number;
  transfersInPaise: number;
  transfersOutPaise: number;
  expensesPaise: number;
}

export interface MoneyOverview {
  hasPots: boolean;
  defaultPotId: string | null;
  earliestAnchorDate: string | null;
  potBalances: PotBalanceBreakdown[];
  activePotBalances: PotBalanceBreakdown[];
  archivedPots: MoneyPot[];
  remainingBalancePaise: number;
  setAsidePaise: number;
}

export interface CombinedBudgetAndMoneyMetrics extends BudgetMetrics {
  hasPots: boolean;
  remainingBalancePaise: number;
  setAsidePaise: number;
  limitedByBalance: boolean;
  isShortfall: boolean;
  shortfallPaise: number;
}

export function getDefaultSpendableForKind(kind: PotKind): boolean {
  return kind !== 'savings';
}

export function parseTimestampMs(isoOrDate: string | undefined): number {
  if (!isoOrDate) return 0;
  const ms = Date.parse(isoOrDate);
  return Number.isFinite(ms) ? ms : 0;
}

/**
 * Resolves the default pot ("Main account") from a list of pots.
 * Prefers an active pot marked isDefault, then an active pot named "Main account",
 * then the first active account pot, then the first active pot.
 */
export function resolveDefaultPotId(pots: ReadonlyArray<MoneyPot>): string | null {
  const active = pots.filter((p) => !p.archived);
  if (active.length === 0) return null;

  const explicitDefault = active.find((p) => p.isDefault);
  if (explicitDefault) return explicitDefault.id;

  const namedMain = active.find((p) => p.name.trim().toLowerCase() === 'main account');
  if (namedMain) return namedMain.id;

  const firstAccount = active.find((p) => p.kind === 'account');
  if (firstAccount) return firstAccount.id;

  return active[0].id;
}

/**
 * Returns the earliest anchorDate across all active (non-archived) pots, or null if none exist.
 */
export function getEarliestAnchorDate(pots: ReadonlyArray<MoneyPot>): string | null {
  let earliest: string | null = null;
  for (const pot of pots) {
    if (pot.archived) continue;
    if (!earliest || pot.anchorDate < earliest) {
      earliest = pot.anchorDate;
    }
  }
  return earliest;
}

/**
 * Returns true if an item (expense or movement) falls strictly after the pot's anchor:
 * - Ignored if dated in the future (> todayDate).
 * - Ignored if dated before pot.anchorDate.
 * - Included if dated strictly after pot.anchorDate (and <= todayDate).
 * - If dated on pot.anchorDate, included only if createdAt > pot.anchorSetAt.
 */
export function isItemAfterPotAnchor(
  itemDate: string,
  itemCreatedAt: string,
  pot: Pick<MoneyPot, 'anchorDate' | 'anchorSetAt'>,
  todayDate: string
): boolean {
  if (!itemDate || itemDate > todayDate) return false;
  if (itemDate < pot.anchorDate) return false;
  if (itemDate > pot.anchorDate) return true;
  return parseTimestampMs(itemCreatedAt) > parseTimestampMs(pot.anchorSetAt);
}

/**
 * Computes balances for every pot, Remaining balance (sum of active spendable pots),
 * and Set aside (sum of active non-spendable pots).
 *
 * Formulas:
 * - Pot balance = anchorBalance + received + transfersIn - transfersOut - expensesPaidFromPot
 * - Missing expense.potId maps to the default pot ("Main account").
 * - Archived pots are excluded from Remaining balance and Set aside.
 */
export function calculateMoneyOverview(params: {
  pots: ReadonlyArray<MoneyPot>;
  movements: ReadonlyArray<MoneyMovement>;
  expenses: ReadonlyArray<Expense>;
  todayDate: string;
}): MoneyOverview {
  const { pots, movements, expenses, todayDate } = params;
  const activePots = pots.filter((p) => !p.archived);
  const archivedPots = pots.filter((p) => p.archived);
  const defaultPotId = resolveDefaultPotId(pots);
  const earliestAnchorDate = getEarliestAnchorDate(pots);
  const hasPots = activePots.length > 0;

  if (pots.length === 0) {
    return {
      hasPots: false,
      defaultPotId: null,
      earliestAnchorDate: null,
      potBalances: [],
      activePotBalances: [],
      archivedPots: [],
      remainingBalancePaise: 0,
      setAsidePaise: 0,
    };
  }

  const byPotId = new Map<string, PotBalanceBreakdown>();
  for (const pot of pots) {
    byPotId.set(pot.id, {
      pot,
      balancePaise: Math.round(pot.anchorBalancePaise),
      receivedPaise: 0,
      transfersInPaise: 0,
      transfersOutPaise: 0,
      expensesPaise: 0,
    });
  }

  // Apply movements (received and transfer)
  for (const movement of movements) {
    const amount = Math.round(movement.amountPaise);
    if (!Number.isFinite(amount) || amount <= 0) continue;

    if (movement.type === 'received') {
      const target = byPotId.get(movement.toPotId);
      if (target && isItemAfterPotAnchor(movement.date, movement.createdAt, target.pot, todayDate)) {
        target.receivedPaise += amount;
        target.balancePaise += amount;
      }
    } else if (movement.type === 'transfer') {
      if (movement.fromPotId && movement.fromPotId !== movement.toPotId) {
        const fromEntry = byPotId.get(movement.fromPotId);
        if (
          fromEntry &&
          isItemAfterPotAnchor(movement.date, movement.createdAt, fromEntry.pot, todayDate)
        ) {
          fromEntry.transfersOutPaise += amount;
          fromEntry.balancePaise -= amount;
        }

        const toEntry = byPotId.get(movement.toPotId);
        if (
          toEntry &&
          isItemAfterPotAnchor(movement.date, movement.createdAt, toEntry.pot, todayDate)
        ) {
          toEntry.transfersInPaise += amount;
          toEntry.balancePaise += amount;
        }
      }
    }
  }

  // Apply expenses (missing potId defaults to Main account)
  for (const expense of expenses) {
    const amount = Math.round(expense.amountPaise);
    if (!Number.isFinite(amount) || amount <= 0) continue;

    const resolvedPotId = expense.potId ?? defaultPotId;
    if (!resolvedPotId) continue;

    const target = byPotId.get(resolvedPotId);
    if (target && isItemAfterPotAnchor(expense.date, expense.createdAt, target.pot, todayDate)) {
      target.expensesPaise += amount;
      target.balancePaise -= amount;
    }
  }

  const potBalances = pots.map((pot) => byPotId.get(pot.id)!);
  const activePotBalances = potBalances.filter((row) => !row.pot.archived);

  let remainingBalancePaise = 0;
  let setAsidePaise = 0;

  for (const row of activePotBalances) {
    if (row.pot.spendable) {
      remainingBalancePaise += row.balancePaise;
    } else {
      setAsidePaise += row.balancePaise;
    }
  }

  return {
    hasPots,
    defaultPotId,
    earliestAnchorDate,
    potBalances,
    activePotBalances,
    archivedPots,
    remainingBalancePaise,
    setAsidePaise,
  };
}

/**
 * Combines cycle budget metrics with money pot balances.
 * - When no active pots exist, every metric is identical to calculateBudgetMetrics().
 * - When active pots exist:
 *   - safePerDayPaise = floor(max(0, min(Budget left, Remaining balance)) / daysLeft)
 *   - limitedByBalance = true when Remaining balance < Budget left (and not already over budget)
 *   - isShortfall = true when Remaining balance < Budget left (shortfallPaise = Budget left - Remaining balance)
 */
export function calculateBudgetAndMoneyMetrics(params: {
  monthlyBudgetPaise: number;
  spentCyclePaise: number;
  cycle: BudgetCycleRange;
  todayDate: string;
  moneyOverview: MoneyOverview;
}): CombinedBudgetAndMoneyMetrics {
  const base = calculateBudgetMetrics({
    monthlyBudgetPaise: params.monthlyBudgetPaise,
    spentCyclePaise: params.spentCyclePaise,
    cycle: params.cycle,
    todayDate: params.todayDate,
  });

  const { hasPots, remainingBalancePaise, setAsidePaise } = params.moneyOverview;

  if (!hasPots) {
    return {
      ...base,
      hasPots: false,
      remainingBalancePaise: 0,
      setAsidePaise: 0,
      limitedByBalance: false,
      isShortfall: false,
      shortfallPaise: 0,
    };
  }

  if (base.monthlyBudgetPaise <= 0) {
    const safePerDayPaise =
      base.daysLeft > 0 ? Math.floor(Math.max(0, remainingBalancePaise) / base.daysLeft) : 0;
    return {
      ...base,
      hasPots: true,
      remainingBalancePaise,
      setAsidePaise,
      safePerDayPaise,
      limitedByBalance: false,
      isShortfall: false,
      shortfallPaise: 0,
    };
  }

  const budgetLeftPaise = base.remainingPaise;
  const limitingPaise = Math.min(budgetLeftPaise, remainingBalancePaise);
  const safePerDayPaise =
    base.daysLeft > 0 ? Math.floor(Math.max(0, limitingPaise) / base.daysLeft) : 0;

  const isShortfall = remainingBalancePaise < budgetLeftPaise;
  const shortfallPaise = isShortfall ? budgetLeftPaise - remainingBalancePaise : 0;
  const limitedByBalance = !base.isOverBudget && remainingBalancePaise < budgetLeftPaise;

  return {
    ...base,
    hasPots: true,
    remainingBalancePaise,
    setAsidePaise,
    safePerDayPaise,
    limitedByBalance,
    isShortfall,
    shortfallPaise,
  };
}
