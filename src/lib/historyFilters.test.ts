import test from 'node:test';
import assert from 'node:assert/strict';
import type { Expense } from '../types/models';
import {
  EMPTY_HISTORY_FILTERS,
  filterExpenses,
  groupExpensesByDate,
  hasActiveHistoryFilters,
  sumExpensesPaise,
} from './historyFilters';

const SAMPLE: Expense[] = [
  {
    id: '1',
    date: '2026-11-27',
    item: 'Milk',
    amountPaise: 1000,
    category: 'Groceries',
    createdAt: '2026-11-27T08:00:00.000Z',
    updatedAt: '2026-11-27T08:00:00.000Z',
  },
  {
    id: '2',
    date: '2026-11-27',
    item: 'Metro Round Ticket',
    amountPaise: 2400,
    amountNote: '14+10',
    category: 'Transport',
    createdAt: '2026-11-27T09:00:00.000Z',
    updatedAt: '2026-11-27T09:00:00.000Z',
  },
  {
    id: '3',
    date: '2026-11-25',
    item: 'Amul Milk Packet',
    amountPaise: 2800,
    category: 'Groceries',
    createdAt: '2026-11-25T07:30:00.000Z',
    updatedAt: '2026-11-25T07:30:00.000Z',
  },
  {
    id: '4',
    date: '2026-11-20',
    item: 'Mess Monthly Pass',
    amountPaise: 115000,
    category: 'Mess & Meals',
    createdAt: '2026-11-20T12:00:00.000Z',
    updatedAt: '2026-11-20T12:00:00.000Z',
  },
];

test('searchText matches item case-insensitively and totals accurately', () => {
  const results = filterExpenses(SAMPLE, {
    ...EMPTY_HISTORY_FILTERS,
    searchText: 'milk',
  });
  assert.equal(results.length, 2);
  assert.deepEqual(
    results.map((e) => e.id),
    ['1', '3']
  );
  assert.equal(sumExpensesPaise(results), 3800);
});

test('category, date range, and min/max amount filters compose cleanly', () => {
  const byCategory = filterExpenses(SAMPLE, {
    ...EMPTY_HISTORY_FILTERS,
    category: 'Transport',
  });
  assert.deepEqual(
    byCategory.map((e) => e.id),
    ['2']
  );

  const byDateRange = filterExpenses(SAMPLE, {
    ...EMPTY_HISTORY_FILTERS,
    startDate: '2026-11-25',
    endDate: '2026-11-27',
  });
  assert.deepEqual(
    byDateRange.map((e) => e.id),
    ['1', '2', '3']
  );

  const byAmount = filterExpenses(SAMPLE, {
    ...EMPTY_HISTORY_FILTERS,
    minAmountRupees: '20',
    maxAmountRupees: '30',
  });
  assert.deepEqual(
    byAmount.map((e) => e.id),
    ['2', '3']
  );
  assert.equal(sumExpensesPaise(byAmount), 5200);

  const noMatch = filterExpenses(SAMPLE, {
    ...EMPTY_HISTORY_FILTERS,
    searchText: 'pizza',
  });
  assert.equal(noMatch.length, 0);
  assert.equal(sumExpensesPaise(noMatch), 0);
});

test('groupExpensesByDate sorts newest dates first with accurate daily totals', () => {
  const groups = groupExpensesByDate(SAMPLE);
  assert.deepEqual(
    groups.map((g) => ({ date: g.date, totalPaise: g.totalPaise, count: g.items.length })),
    [
      { date: '2026-11-27', totalPaise: 3400, count: 2 },
      { date: '2026-11-25', totalPaise: 2800, count: 1 },
      { date: '2026-11-20', totalPaise: 115000, count: 1 },
    ]
  );
  // Within 2026-11-27, newer createdAt (09:00) comes before 08:00
  assert.equal(groups[0].items[0].id, '2');
  assert.equal(groups[0].items[1].id, '1');
});

test('hasActiveHistoryFilters detects empty vs active filter states', () => {
  assert.equal(hasActiveHistoryFilters(EMPTY_HISTORY_FILTERS), false);
  assert.equal(hasActiveHistoryFilters({ ...EMPTY_HISTORY_FILTERS, searchText: 'milk' }), true);
  assert.equal(hasActiveHistoryFilters({ ...EMPTY_HISTORY_FILTERS, minAmountRupees: '10' }), true);
});
