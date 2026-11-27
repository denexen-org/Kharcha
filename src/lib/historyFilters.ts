import type { Expense, ExpenseCategory } from '../types/models';

export interface HistoryFilters {
  searchText: string;
  category: ExpenseCategory | 'all';
  startDate: string; // '' or YYYY-MM-DD
  endDate: string; // '' or YYYY-MM-DD
  minAmountRupees: string; // '' or positive/zero numeric string
  maxAmountRupees: string; // '' or positive/zero numeric string
}

export const EMPTY_HISTORY_FILTERS: HistoryFilters = {
  searchText: '',
  category: 'all',
  startDate: '',
  endDate: '',
  minAmountRupees: '',
  maxAmountRupees: '',
};

export interface ExpenseDayGroup {
  date: string;
  totalPaise: number;
  items: Expense[];
}

function parseOptionalRupeesToPaise(raw: string): number | null {
  const cleaned = raw.replace(/[₹,\s]/g, '').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100);
}

export function hasActiveHistoryFilters(filters: HistoryFilters): boolean {
  return (
    filters.searchText.trim().length > 0 ||
    filters.category !== 'all' ||
    filters.startDate.trim().length > 0 ||
    filters.endDate.trim().length > 0 ||
    filters.minAmountRupees.trim().length > 0 ||
    filters.maxAmountRupees.trim().length > 0
  );
}

export function filterExpenses(expenses: Expense[], filters: HistoryFilters): Expense[] {
  const needle = filters.searchText.trim().toLowerCase();
  const minPaise = parseOptionalRupeesToPaise(filters.minAmountRupees);
  const maxPaise = parseOptionalRupeesToPaise(filters.maxAmountRupees);
  const startDate = filters.startDate.trim();
  const endDate = filters.endDate.trim();

  return expenses.filter((expense) => {
    if (needle && !expense.item.toLowerCase().includes(needle)) {
      return false;
    }
    if (filters.category !== 'all' && expense.category !== filters.category) {
      return false;
    }
    if (startDate && expense.date < startDate) {
      return false;
    }
    if (endDate && expense.date > endDate) {
      return false;
    }
    if (minPaise !== null && expense.amountPaise < minPaise) {
      return false;
    }
    if (maxPaise !== null && expense.amountPaise > maxPaise) {
      return false;
    }
    return true;
  });
}

export function sumExpensesPaise(expenses: Expense[]): number {
  return expenses.reduce((sum, expense) => sum + expense.amountPaise, 0);
}

export function groupExpensesByDate(expenses: Expense[]): ExpenseDayGroup[] {
  const byDate = new Map<string, Expense[]>();
  for (const expense of expenses) {
    const bucket = byDate.get(expense.date);
    if (bucket) {
      bucket.push(expense);
    } else {
      byDate.set(expense.date, [expense]);
    }
  }

  return Array.from(byDate.entries())
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([date, items]) => {
      const sortedItems = [...items].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return {
        date,
        totalPaise: sumExpensesPaise(sortedItems),
        items: sortedItems,
      };
    });
}
