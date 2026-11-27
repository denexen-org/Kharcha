import type { Expense } from '../types/models';
import type { BudgetCycleRange } from '../utils/dates';
import { normalizeItemKey } from './parseExpense';

export type BudgetStatusTone = 'ok' | 'warning' | 'over' | 'neutral';

export interface BudgetMetrics {
  monthlyBudgetPaise: number;
  spentCyclePaise: number;
  remainingPaise: number;
  isOverBudget: boolean;
  overByPaise: number;
  totalDays: number;
  daysLeft: number;
  safePerDayPaise: number;
  percentUsed: number;
  progressPercent: number;
  statusTone: BudgetStatusTone;
  statusLabel: string;
}

export interface CategoryBreakdownRow {
  category: string;
  totalPaise: number;
  count: number;
  percent: number; // Integer percentage; all rows sum to exactly 100
}

export interface DailySpendingPoint {
  date: string; // YYYY-MM-DD
  dayOfMonth: number;
  shortLabel: string; // e.g. "27 Nov"
  totalPaise: number;
  count: number;
}

export interface FrequentItemRow {
  key: string;
  item: string;
  count: number;
  totalPaise: number;
}

const MS_PER_DAY = 86_400_000;

function isoToUtcMs(isoDate: string): number {
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return 0;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

function utcMsToIso(ms: number): string {
  const date = new Date(ms);
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatShortDay(isoDate: string): string {
  const ms = isoToUtcMs(isoDate);
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  }).format(new Date(ms));
}

export function countDaysInclusive(startIso: string, endIso: string): number {
  const startMs = isoToUtcMs(startIso);
  const endMs = isoToUtcMs(endIso);
  if (endMs < startMs) return 0;
  return Math.floor((endMs - startMs) / MS_PER_DAY) + 1;
}

export function listCycleDates(cycle: BudgetCycleRange): string[] {
  const startMs = isoToUtcMs(cycle.startDate);
  const endMs = isoToUtcMs(cycle.endDate);
  if (endMs < startMs) return [];

  const dates: string[] = [];
  for (let ms = startMs; ms <= endMs; ms += MS_PER_DAY) {
    dates.push(utcMsToIso(ms));
  }
  return dates;
}

/**
 * Computes cycle budget metrics from stored expenses and settings (never stores duplicate totals).
 * - daysLeft counts today through cycle.endDate inclusive (minimum 1 on the last day of the cycle).
 * - safePerDayPaise = floor(remainingPaise / daysLeft) so daily spending stays within budget.
 */
export function calculateBudgetMetrics(params: {
  monthlyBudgetPaise: number;
  spentCyclePaise: number;
  cycle: BudgetCycleRange;
  todayDate: string;
}): BudgetMetrics {
  const monthlyBudgetPaise = Math.max(0, Math.round(params.monthlyBudgetPaise));
  const spentCyclePaise = Math.max(0, Math.round(params.spentCyclePaise));
  const totalDays = Math.max(1, countDaysInclusive(params.cycle.startDate, params.cycle.endDate));

  let daysLeft: number;
  if (params.todayDate < params.cycle.startDate) {
    daysLeft = totalDays;
  } else if (params.todayDate > params.cycle.endDate) {
    daysLeft = 0;
  } else {
    daysLeft = countDaysInclusive(params.todayDate, params.cycle.endDate);
  }

  if (monthlyBudgetPaise <= 0) {
    return {
      monthlyBudgetPaise: 0,
      spentCyclePaise,
      remainingPaise: 0,
      isOverBudget: false,
      overByPaise: 0,
      totalDays,
      daysLeft,
      safePerDayPaise: 0,
      percentUsed: 0,
      progressPercent: 0,
      statusTone: 'neutral',
      statusLabel: 'No budget set',
    };
  }

  const remainingPaise = monthlyBudgetPaise - spentCyclePaise;
  const isOverBudget = spentCyclePaise > monthlyBudgetPaise;
  const overByPaise = isOverBudget ? spentCyclePaise - monthlyBudgetPaise : 0;
  const rawPercent = (spentCyclePaise / monthlyBudgetPaise) * 100;
  const percentUsed = Math.round(rawPercent);
  const progressPercent = Math.min(100, Math.max(0, rawPercent));

  const safePerDayPaise =
    !isOverBudget && daysLeft > 0 ? Math.floor(remainingPaise / daysLeft) : 0;

  let statusTone: BudgetStatusTone;
  let statusLabel: string;
  if (isOverBudget) {
    statusTone = 'over';
    statusLabel = 'Over budget';
  } else if (percentUsed >= 80) {
    statusTone = 'warning';
    statusLabel = `${percentUsed}% used`;
  } else {
    statusTone = 'ok';
    statusLabel = 'On track';
  }

  return {
    monthlyBudgetPaise,
    spentCyclePaise,
    remainingPaise,
    isOverBudget,
    overByPaise,
    totalDays,
    daysLeft,
    safePerDayPaise,
    percentUsed,
    progressPercent,
    statusTone,
    statusLabel,
  };
}

/**
 * Computes sorted category spending breakdown with integer percentages guaranteed
 * to total exactly 100 via the Largest Remainder (Hamilton) method.
 */
export function computeCategoryBreakdown(expenses: Expense[]): CategoryBreakdownRow[] {
  const byCategory = new Map<string, { totalPaise: number; count: number }>();

  let grandTotalPaise = 0;
  for (const expense of expenses) {
    if (expense.amountPaise <= 0) continue;
    grandTotalPaise += expense.amountPaise;
    const key = expense.category || 'Other';
    const current = byCategory.get(key) ?? { totalPaise: 0, count: 0 };
    current.totalPaise += expense.amountPaise;
    current.count += 1;
    byCategory.set(key, current);
  }

  if (grandTotalPaise <= 0) {
    return [];
  }

  const rawRows = Array.from(byCategory.entries())
    .map(([category, stats]) => {
      const exactPercent = (stats.totalPaise / grandTotalPaise) * 100;
      const floored = Math.floor(exactPercent);
      return {
        category,
        totalPaise: stats.totalPaise,
        count: stats.count,
        floored,
        remainder: exactPercent - floored,
      };
    })
    .sort((a, b) => {
      if (b.totalPaise !== a.totalPaise) return b.totalPaise - a.totalPaise;
      return a.category.localeCompare(b.category);
    });

  const flooredSum = rawRows.reduce((sum, row) => sum + row.floored, 0);
  let remainingPoints = 100 - flooredSum;

  // Distribute leftover percentage points to highest remainders (tie-break: higher spend, then name)
  const indicesByRemainder = rawRows
    .map((row, index) => ({ index, remainder: row.remainder, totalPaise: row.totalPaise }))
    .sort((a, b) => {
      if (b.remainder !== a.remainder) return b.remainder - a.remainder;
      if (b.totalPaise !== a.totalPaise) return b.totalPaise - a.totalPaise;
      return a.index - b.index;
    });

  const percents = rawRows.map((row) => row.floored);
  for (let i = 0; i < indicesByRemainder.length && remainingPoints > 0; i += 1) {
    percents[indicesByRemainder[i].index] += 1;
    remainingPoints -= 1;
  }

  return rawRows.map((row, index) => ({
    category: row.category,
    totalPaise: row.totalPaise,
    count: row.count,
    percent: percents[index],
  }));
}

/**
 * Computes one bar per calendar day in the selected budget cycle.
 */
export function computeDailySpending(
  expenses: Expense[],
  cycle: BudgetCycleRange
): DailySpendingPoint[] {
  const byDate = new Map<string, { totalPaise: number; count: number }>();
  for (const expense of expenses) {
    const current = byDate.get(expense.date) ?? { totalPaise: 0, count: 0 };
    current.totalPaise += expense.amountPaise;
    current.count += 1;
    byDate.set(expense.date, current);
  }

  return listCycleDates(cycle).map((date) => {
    const stats = byDate.get(date) ?? { totalPaise: 0, count: 0 };
    const dayOfMonth = Number(date.slice(8, 10));
    return {
      date,
      dayOfMonth,
      shortLabel: formatShortDay(date),
      totalPaise: stats.totalPaise,
      count: stats.count,
    };
  });
}

/**
 * Returns the top N largest single expenses in descending amount order.
 */
export function getTopBiggestExpenses(expenses: Expense[], limit: number = 5): Expense[] {
  return [...expenses]
    .sort((a, b) => {
      if (b.amountPaise !== a.amountPaise) return b.amountPaise - a.amountPaise;
      if (b.date !== a.date) return b.date.localeCompare(a.date);
      return b.createdAt.localeCompare(a.createdAt);
    })
    .slice(0, Math.max(0, limit));
}

/**
 * Groups expenses case-insensitively by item name to surface the most frequent purchases.
 */
export function getMostFrequentItems(expenses: Expense[], limit: number = 8): FrequentItemRow[] {
  const byKey = new Map<string, FrequentItemRow>();

  for (const expense of expenses) {
    const key = normalizeItemKey(expense.item);
    if (!key) continue;
    const existing = byKey.get(key);
    if (existing) {
      existing.count += 1;
      existing.totalPaise += expense.amountPaise;
    } else {
      byKey.set(key, {
        key,
        item: expense.item,
        count: 1,
        totalPaise: expense.amountPaise,
      });
    }
  }

  return Array.from(byKey.values())
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      if (b.totalPaise !== a.totalPaise) return b.totalPaise - a.totalPaise;
      return a.item.localeCompare(b.item);
    })
    .slice(0, Math.max(0, limit));
}
