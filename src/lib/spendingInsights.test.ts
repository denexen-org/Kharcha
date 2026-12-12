import test from 'node:test';
import assert from 'node:assert/strict';
import type { Expense, RecurringBill } from '../types/models';
import { addDaysIso, getBudgetCycleKey, getBudgetCycleRange } from '../utils/dates';
import {
  BACKUP_NUDGE_SNOOZE_DAYS,
  calculateSpendingPace,
  computeCycleComparison,
  evaluateCategoryBudgets,
  evaluateRecurringBills,
  getRecurringBillDueDateInCycle,
  runSpendingControlSelfTests,
  shouldShowBackupNudge,
  SPENDING_CONTROL_SELF_TEST_COUNT,
} from './spendingInsights';

function exp(
  id: string,
  date: string,
  item: string,
  amountPaise: number,
  category: string
): Expense {
  return {
    id,
    date,
    item,
    amountPaise,
    category,
    createdAt: `${date}T09:00:00.000Z`,
    updatedAt: `${date}T09:00:00.000Z`,
  };
}

test('Hand-calculated Example 1: Spending pace with and without >₹1,000 one-offs and Rent & Bills', () => {
  // Cycle: 1 Dec 2026 to 31 Dec 2026. Today: 15 Dec 2026 (Day 15, daysLeft = 17 inclusive).
  // Monthly budget: ₹6,000 (600,000 paise).
  // Last 14 days window: [2026-12-02, 2026-12-15].
  // Expenses in window:
  //   - 2026-12-02: Rent ₹4,000 (Rent & Bills) -> EXCLUDED by category
  //   - 2026-12-05: Headphones ₹1,250 (Shopping) -> EXCLUDED (> ₹1,000)
  //   - 2026-12-06: Mess Pass ₹1,000 (Mess & Meals) -> INCLUDED (exactly ₹1,000)
  //   - 2026-12-10: Groceries ₹400 (Groceries) -> INCLUDED
  //   - 2026-12-14: Snacks ₹700 (Snacks & Drinks) -> INCLUDED
  // Qualifying 14-day total = ₹2,100 -> typicalDaily = 210,000 / 14 = 15,000 paise (₹150/day).
  // Spent so far in cycle = ₹3,000 (300,000 paise).
  // Projected cycle end = 300,000 + 15,000 * 17 = 555,000 paise (₹5,550).
  // Delta vs ₹6,000 budget = -45,000 paise (about ₹450 under budget).
  const cycle = getBudgetCycleRange('2026-12-15', 1);
  const pace = calculateSpendingPace({
    expenses: [
      exp('1', '2026-12-02', 'Room Rent', 400_000, 'Rent & Bills'),
      exp('2', '2026-12-05', 'Headphones', 125_000, 'Shopping'),
      exp('3', '2026-12-06', 'Mess Pass', 100_000, 'Mess & Meals'),
      exp('4', '2026-12-10', 'Groceries', 40_000, 'Groceries'),
      exp('5', '2026-12-14', 'Snacks', 70_000, 'Snacks & Drinks'),
      exp('6', '2026-12-01', 'Old coffee outside 14d', 50_000, 'Snacks & Drinks'),
    ],
    cycle,
    todayDate: '2026-12-15',
    spentCyclePaise: 300_000,
    monthlyBudgetPaise: 600_000,
    daysLeft: 17,
  });

  assert.equal(pace.visible, true);
  assert.equal(pace.qualifyingTotalPaise, 210_000);
  assert.equal(pace.qualifyingCount, 3);
  assert.equal(pace.excludedCount, 2);
  assert.equal(pace.typicalDailyPaise, 15_000);
  assert.equal(pace.projectedTotalPaise, 555_000);
  assert.equal(pace.deltaFromBudgetPaise, -45_000);
  assert.equal(pace.status, 'under');

  // Without one-offs, projected over budget when typicalDaily pushes past ₹6,000
  // Qualifying 14-day total = ₹3,500 -> ₹250/day -> 3,000 + 250 * 17 = ₹7,250 (+₹1,250 over)
  const overPace = calculateSpendingPace({
    expenses: [
      exp('a', '2026-12-04', 'Meals', 90_000, 'Mess & Meals'),
      exp('b', '2026-12-08', 'Meals', 90_000, 'Mess & Meals'),
      exp('c', '2026-12-11', 'Meals', 90_000, 'Mess & Meals'),
      exp('d', '2026-12-14', 'Meals', 80_000, 'Mess & Meals'),
    ],
    cycle,
    todayDate: '2026-12-15',
    spentCyclePaise: 300_000,
    monthlyBudgetPaise: 600_000,
    daysLeft: 17,
  });
  assert.equal(overPace.typicalDailyPaise, 25_000);
  assert.equal(overPace.projectedTotalPaise, 725_000);
  assert.equal(overPace.deltaFromBudgetPaise, 125_000);
  assert.equal(overPace.status, 'over');
});

test('Spending pace is hidden in the first 3 days of a cycle and shown from day 4', () => {
  const cycle = getBudgetCycleRange('2026-12-01', 1);
  const expenses = [exp('1', '2026-12-01', 'Tea', 14_000, 'Snacks & Drinks')];

  for (const date of ['2026-12-01', '2026-12-02', '2026-12-03']) {
    const res = calculateSpendingPace({
      expenses,
      cycle,
      todayDate: date,
      spentCyclePaise: 14_000,
      monthlyBudgetPaise: 500_000,
      daysLeft: 29,
    });
    assert.equal(res.visible, false);
    assert.equal(res.hiddenReason, 'early-cycle');
  }

  const day4 = calculateSpendingPace({
    expenses,
    cycle,
    todayDate: '2026-12-04',
    spentCyclePaise: 14_000,
    monthlyBudgetPaise: 500_000,
    daysLeft: 28,
  });
  assert.equal(day4.visible, true);
  assert.equal(day4.dayNumberInCycle, 4);
});

test('Hand-calculated Example 2: Cycle comparison with up/down %, biggest changes, and empty previous cycle', () => {
  // Previous cycle: Mess ₹2,000, Snacks ₹1,000, Transport ₹500 -> Total ₹3,500
  // Current cycle:  Mess ₹2,500 (+₹500, +25%), Snacks ₹700 (-₹300, -30%), Study ₹400 (New), Transport ₹0 (-₹500, -100%) -> Total ₹3,600 (+₹100, +3%)
  const previousExpenses = [
    exp('p1', '2026-11-05', 'Mess', 200_000, 'Mess & Meals'),
    exp('p2', '2026-11-10', 'Chai', 100_000, 'Snacks & Drinks'),
    exp('p3', '2026-11-15', 'Metro', 50_000, 'Transport'),
  ];
  const currentExpenses = [
    exp('c1', '2026-12-05', 'Mess', 250_000, 'Mess & Meals'),
    exp('c2', '2026-12-10', 'Chai', 70_000, 'Snacks & Drinks'),
    exp('c3', '2026-12-12', 'Books', 40_000, 'Study'),
  ];

  const comparison = computeCycleComparison({ currentExpenses, previousExpenses });
  assert.equal(comparison.hasPreviousData, true);
  assert.equal(comparison.previousTotalPaise, 350_000);
  assert.equal(comparison.currentTotalPaise, 360_000);
  assert.equal(comparison.totalDeltaPaise, 10_000);
  assert.equal(comparison.totalPercentChange, 3); // round(100/3500 * 100) = round(2.857) = 3%
  assert.equal(comparison.totalDirection, 'up');

  const mess = comparison.categories.find((c) => c.category === 'Mess & Meals');
  const snacks = comparison.categories.find((c) => c.category === 'Snacks & Drinks');
  const study = comparison.categories.find((c) => c.category === 'Study');
  const transport = comparison.categories.find((c) => c.category === 'Transport');

  assert.equal(mess?.deltaPaise, 50_000);
  assert.equal(mess?.percentChange, 25);
  assert.equal(snacks?.deltaPaise, -30_000);
  assert.equal(snacks?.percentChange, -30);
  assert.equal(study?.isNew, true);
  assert.equal(study?.percentChange, null);
  assert.equal(transport?.isDropped, true);
  assert.equal(transport?.percentChange, -100);
  assert.equal(comparison.biggestChanges.length, 3);

  // Missing previous cycle
  const noPrev = computeCycleComparison({ currentExpenses, previousExpenses: [] });
  assert.equal(noPrev.hasPreviousData, false);
  assert.equal(noPrev.totalPercentChange, null);
  assert.equal(noPrev.previousTotalPaise, 0);
});

test('Hand-calculated Example 3: Category budget thresholds at exact 79%, 80%, 100%, and 115%', () => {
  const expenses = [
    exp('1', '2026-12-03', 'Coffee', 79_000, 'Snacks & Drinks'), // 790 / 1000 = 79% -> ok
    exp('2', '2026-12-04', 'Auto', 80_000, 'Transport'), // 800 / 1000 = 80% -> warning
    exp('3', '2026-12-05', 'Milk', 100_000, 'Groceries'), // 1000 / 1000 = 100% -> over
    exp('4', '2026-12-06', 'Tiffin', 230_000, 'Mess & Meals'), // 2300 / 2000 = 115% -> over
  ];

  const evaluation = evaluateCategoryBudgets({
    expenses,
    categoryBudgets: {
      'Snacks & Drinks': 100_000,
      Transport: 100_000,
      Groceries: 100_000,
      'Mess & Meals': 200_000,
    },
  });

  assert.equal(evaluation.byCategory.get('snacks & drinks')?.status, 'ok');
  assert.equal(evaluation.byCategory.get('snacks & drinks')?.percentUsed, 79);

  assert.equal(evaluation.byCategory.get('transport')?.status, 'warning');
  assert.equal(evaluation.byCategory.get('transport')?.percentUsed, 80);

  assert.equal(evaluation.byCategory.get('groceries')?.status, 'over');
  assert.equal(evaluation.byCategory.get('groceries')?.percentUsed, 100);
  assert.equal(evaluation.byCategory.get('groceries')?.overByPaise, 0);

  assert.equal(evaluation.byCategory.get('mess & meals')?.status, 'over');
  assert.equal(evaluation.byCategory.get('mess & meals')?.percentUsed, 115);
  assert.equal(evaluation.byCategory.get('mess & meals')?.overByPaise, 30_000);

  // Only >= 80% and >= 100% produce Today alert chips
  assert.deepEqual(
    evaluation.alertChips.map((c) => c.category),
    ['Mess & Meals', 'Groceries', 'Transport']
  );
});

test('Recurring bills due/overdue/future, skip, duplicate prevention, and custom cycle start day clamping', () => {
  // Custom cycle: 10 Feb 2026 to 9 Mar 2026
  const customCycle = getBudgetCycleRange('2026-02-20', 10);
  assert.equal(customCycle.startDate, '2026-02-10');
  assert.equal(customCycle.endDate, '2026-03-09');
  assert.equal(getRecurringBillDueDateInCycle(31, customCycle), '2026-02-28');
  assert.equal(getRecurringBillDueDateInCycle(5, customCycle), '2026-03-05');

  const cycleKey = getBudgetCycleKey(customCycle);
  const bills: RecurringBill[] = [
    {
      id: 'b-overdue',
      name: 'Broadband',
      amountPaise: 59_900,
      category: 'Rent & Bills',
      dayOfMonth: 15,
      active: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'b-logged',
      name: 'Room Rent',
      amountPaise: 500_000,
      category: 'Rent & Bills',
      dayOfMonth: 10,
      active: true,
      lastLoggedCycle: cycleKey,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-02-10T00:00:00.000Z',
    },
    {
      id: 'b-skipped',
      name: 'Gym',
      amountPaise: 80_000,
      category: 'Other',
      dayOfMonth: 12,
      active: true,
      lastSkippedCycle: cycleKey,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-02-12T00:00:00.000Z',
    },
    {
      id: 'b-paused',
      name: 'Old OTT',
      amountPaise: 19_900,
      category: 'Fun & Trips',
      dayOfMonth: 11,
      active: false,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'b-upcoming',
      name: 'Phone',
      amountPaise: 29_900,
      category: 'Rent & Bills',
      dayOfMonth: 5,
      active: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
  ];

  const evaluated = evaluateRecurringBills({
    bills,
    cycle: customCycle,
    todayDate: '2026-02-20',
  });

  assert.equal(evaluated.dueBills.length, 1);
  assert.equal(evaluated.dueBills[0].bill.id, 'b-overdue');
  assert.equal(evaluated.dueBills[0].isOverdue, true);
  assert.equal(evaluated.dueBills[0].daysOverdue, 5);
  assert.equal(evaluated.upcomingBills.length, 1);
  assert.equal(evaluated.upcomingBills[0].dueDate, '2026-03-05');
  assert.equal(evaluated.doneBills.length, 2);
});

test('Backup nudge triggers after 30 days, hides when empty or snoozed for 7 days', () => {
  const today = '2026-12-12';
  assert.equal(shouldShowBackupNudge({ todayDate: today, hasExpenses: false }).show, false);
  assert.equal(shouldShowBackupNudge({ todayDate: today, hasExpenses: true }).show, true);

  assert.equal(
    shouldShowBackupNudge({ todayDate: today, lastBackupAt: '2026-11-13', hasExpenses: true }).show,
    false
  );
  assert.equal(
    shouldShowBackupNudge({ todayDate: today, lastBackupAt: '2026-11-12', hasExpenses: true }).show,
    true
  );

  const snoozedUntil = addDaysIso(today, BACKUP_NUDGE_SNOOZE_DAYS);
  assert.equal(snoozedUntil, '2026-12-19');
  assert.equal(
    shouldShowBackupNudge({
      todayDate: '2026-12-18',
      lastBackupAt: '2026-10-01',
      backupNudgeSnoozedUntil: snoozedUntil,
      hasExpenses: true,
    }).show,
    false
  );
  assert.equal(
    shouldShowBackupNudge({
      todayDate: '2026-12-19',
      lastBackupAt: '2026-10-01',
      backupNudgeSnoozedUntil: snoozedUntil,
      hasExpenses: true,
    }).show,
    true
  );
});

test('In-app spending control self-test suite passes all cases', () => {
  const results = runSpendingControlSelfTests();
  assert.equal(results.length, SPENDING_CONTROL_SELF_TEST_COUNT);
  for (const result of results) {
    assert.equal(result.passed, true, `${result.id} failed: ${result.actualSummary}`);
  }
});
