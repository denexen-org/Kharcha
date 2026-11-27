import test from 'node:test';
import assert from 'node:assert/strict';
import type { Expense } from '../types/models';
import { getBudgetCycleRange } from '../utils/dates';
import {
  calculateBudgetMetrics,
  computeCategoryBreakdown,
  computeDailySpending,
  getMostFrequentItems,
  getTopBiggestExpenses,
} from './summary';

function makeExpense(overrides: Partial<Expense> & Pick<Expense, 'id' | 'date' | 'item' | 'amountPaise' | 'category'>): Expense {
  return {
    createdAt: `${overrides.date}T10:00:00.000Z`,
    updatedAt: `${overrides.date}T10:00:00.000Z`,
    ...overrides,
  };
}

test('budget 8180 examples compute exact remaining, days left, safe-per-day, and text status', () => {
  const cycle = getBudgetCycleRange('2026-11-21', 1); // 2026-11-01 .. 2026-11-30 (30 days)
  // Example 1: On track — budget ₹8,180, spent ₹2,180, today Nov 21 -> 10 days left (21..30)
  const ex1 = calculateBudgetMetrics({
    monthlyBudgetPaise: 818_000,
    spentCyclePaise: 218_000,
    cycle,
    todayDate: '2026-11-21',
  });
  assert.equal(ex1.remainingPaise, 600_000);
  assert.equal(ex1.daysLeft, 10);
  assert.equal(ex1.safePerDayPaise, 60_000); // ₹600/day
  assert.equal(ex1.isOverBudget, false);
  assert.equal(ex1.statusTone, 'ok');
  assert.equal(ex1.statusLabel, 'On track');

  // Example 2: Warning (>= 80% used) — budget ₹8,180, spent ₹7,000, today Nov 27 -> 4 days left (27..30)
  const ex2 = calculateBudgetMetrics({
    monthlyBudgetPaise: 818_000,
    spentCyclePaise: 700_000,
    cycle,
    todayDate: '2026-11-27',
  });
  assert.equal(ex2.remainingPaise, 118_000); // ₹1,180
  assert.equal(ex2.daysLeft, 4);
  assert.equal(ex2.safePerDayPaise, 29_500); // ₹295/day
  assert.equal(ex2.percentUsed, 86);
  assert.equal(ex2.statusTone, 'warning');
  assert.equal(ex2.statusLabel, '86% used');

  // Example 3: Over budget — budget ₹8,180, spent ₹9,000 -> Over by ₹820
  const ex3 = calculateBudgetMetrics({
    monthlyBudgetPaise: 818_000,
    spentCyclePaise: 900_000,
    cycle,
    todayDate: '2026-11-27',
  });
  assert.equal(ex3.isOverBudget, true);
  assert.equal(ex3.overByPaise, 82_000); // ₹820
  assert.equal(ex3.safePerDayPaise, 0);
  assert.equal(ex3.statusTone, 'over');
  assert.equal(ex3.statusLabel, 'Over budget');

  // Last day of cycle -> daysLeft is 1
  const lastDay = calculateBudgetMetrics({
    monthlyBudgetPaise: 818_000,
    spentCyclePaise: 718_000,
    cycle,
    todayDate: '2026-11-30',
  });
  assert.equal(lastDay.daysLeft, 1);
  assert.equal(lastDay.safePerDayPaise, 100_000);
});

test('changing cycle start day updates cycle date range and daysLeft accurately', () => {
  const cycleDay1 = getBudgetCycleRange('2026-11-27', 1);
  assert.equal(cycleDay1.startDate, '2026-11-01');
  assert.equal(cycleDay1.endDate, '2026-11-30');

  const cycleDay10 = getBudgetCycleRange('2026-11-27', 10);
  assert.equal(cycleDay10.startDate, '2026-11-10');
  assert.equal(cycleDay10.endDate, '2026-12-09');

  const metrics = calculateBudgetMetrics({
    monthlyBudgetPaise: 818_000,
    spentCyclePaise: 418_000,
    cycle: cycleDay10,
    todayDate: '2026-11-27',
  });
  // Nov 27..30 (4 days) + Dec 1..9 (9 days) = 13 days left
  assert.equal(metrics.daysLeft, 13);
  assert.equal(metrics.remainingPaise, 400_000);
  assert.equal(metrics.safePerDayPaise, Math.floor(400_000 / 13));
});

test('computeCategoryBreakdown percentages ALWAYS sum to 100 across tricky splits', () => {
  // 3-way equal split (33.33% each -> 34 + 33 + 33 = 100)
  const threeEqual = [
    makeExpense({ id: '1', date: '2026-11-27', item: 'Milk', amountPaise: 10_000, category: 'Groceries' }),
    makeExpense({ id: '2', date: '2026-11-27', item: 'Metro', amountPaise: 10_000, category: 'Transport' }),
    makeExpense({ id: '3', date: '2026-11-27', item: 'Chai', amountPaise: 10_000, category: 'Snacks & Drinks' }),
  ];
  const threeRows = computeCategoryBreakdown(threeEqual);
  assert.equal(threeRows.reduce((s, r) => s + r.percent, 0), 100);
  assert.equal(threeRows.length, 3);

  // 7-way uneven split
  const sevenMixed = [
    makeExpense({ id: 'a', date: '2026-11-02', item: 'Rent', amountPaise: 450_000, category: 'Rent & Bills' }),
    makeExpense({ id: 'b', date: '2026-11-05', item: 'Mess', amountPaise: 185_000, category: 'Mess & Meals' }),
    makeExpense({ id: 'c', date: '2026-11-07', item: 'Metro', amountPaise: 62_300, category: 'Transport' }),
    makeExpense({ id: 'd', date: '2026-11-10', item: 'Milk', amountPaise: 41_700, category: 'Groceries' }),
    makeExpense({ id: 'e', date: '2026-11-12', item: 'Tea', amountPaise: 33_300, category: 'Snacks & Drinks' }),
    makeExpense({ id: 'f', date: '2026-11-15', item: 'Notebook', amountPaise: 12_900, category: 'Study' }),
    makeExpense({ id: 'g', date: '2026-11-20', item: 'Soap', amountPaise: 4_800, category: 'Personal & Household' }),
  ];
  const sevenRows = computeCategoryBreakdown(sevenMixed);
  assert.equal(sevenRows.reduce((s, r) => s + r.percent, 0), 100);
  assert.equal(sevenRows[0].category, 'Rent & Bills');
  assert.equal(sevenRows[sevenRows.length - 1].category, 'Personal & Household');

  // Empty list -> empty array
  assert.deepEqual(computeCategoryBreakdown([]), []);
});

test('computeDailySpending, getTopBiggestExpenses, and getMostFrequentItems work accurately', () => {
  const cycle = getBudgetCycleRange('2026-11-27', 1);
  const expenses: Expense[] = [
    makeExpense({ id: '1', date: '2026-11-01', item: 'Milk', amountPaise: 1_000, category: 'Groceries' }),
    makeExpense({ id: '2', date: '2026-11-02', item: 'milk', amountPaise: 1_400, category: 'Groceries' }),
    makeExpense({ id: '3', date: '2026-11-02', item: 'Metro', amountPaise: 2_800, category: 'Transport' }),
    makeExpense({ id: '4', date: '2026-11-05', item: 'Rent', amountPaise: 400_000, category: 'Rent & Bills' }),
    makeExpense({ id: '5', date: '2026-11-08', item: 'Mess', amountPaise: 250_000, category: 'Mess & Meals' }),
    makeExpense({ id: '6', date: '2026-11-12', item: 'Shoes', amountPaise: 120_000, category: 'Shopping' }),
    makeExpense({ id: '7', date: '2026-11-15', item: 'Wifi', amountPaise: 49_900, category: 'Rent & Bills' }),
    makeExpense({ id: '8', date: '2026-11-20', item: 'Milk', amountPaise: 1_000, category: 'Groceries' }),
    makeExpense({ id: '9', date: '2026-11-27', item: 'Movie', amountPaise: 25_000, category: 'Fun & Trips' }),
  ];

  const daily = computeDailySpending(expenses, cycle);
  assert.equal(daily.length, 30);
  assert.equal(daily[0].date, '2026-11-01');
  assert.equal(daily[0].totalPaise, 1_000);
  assert.equal(daily[1].date, '2026-11-02');
  assert.equal(daily[1].totalPaise, 4_200);
  assert.equal(daily[1].count, 2);
  assert.equal(daily[2].totalPaise, 0);

  const top5 = getTopBiggestExpenses(expenses, 5);
  assert.equal(top5.length, 5);
  assert.deepEqual(
    top5.map((e) => e.item),
    ['Rent', 'Mess', 'Shoes', 'Wifi', 'Movie']
  );

  const frequent = getMostFrequentItems(expenses, 5);
  assert.equal(frequent[0].key, 'milk');
  assert.equal(frequent[0].count, 3);
  assert.equal(frequent[0].totalPaise, 3_400);
});
