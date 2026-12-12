import type { Expense, MoneyMovement, MoneyPot } from '../types/models';
import { getBudgetCycleRange, isDateInRange } from '../utils/dates';
import { formatInr } from '../utils/money';
import {
  calculateBudgetAndMoneyMetrics,
  calculateMoneyOverview,
  type CombinedBudgetAndMoneyMetrics,
  type MoneyOverview,
} from './moneyPots';

export interface MoneySelfTestResult {
  id: string;
  label: string;
  expectedSummary: string;
  actualSummary: string;
  passed: boolean;
}

export const MONEY_SELF_TEST_COUNT = 14;

function makePot(overrides: Partial<MoneyPot> & { id: string; name: string }): MoneyPot {
  return {
    kind: 'account',
    anchorBalancePaise: 0,
    anchorDate: '2026-12-01',
    anchorSetAt: '2026-12-01T08:00:00.000Z',
    spendable: true,
    archived: false,
    createdAt: '2026-12-01T08:00:00.000Z',
    updatedAt: '2026-12-01T08:00:00.000Z',
    ...overrides,
  };
}

function makeExpense(
  overrides: Partial<Expense> & { id: string; date: string; amountPaise: number }
): Expense {
  return {
    item: 'Test expense',
    category: 'Other',
    createdAt: `${overrides.date}T12:00:00.000Z`,
    updatedAt: `${overrides.date}T12:00:00.000Z`,
    ...overrides,
  };
}

function makeMovement(
  overrides: Partial<MoneyMovement> & {
    id: string;
    date: string;
    type: 'received' | 'transfer';
    toPotId: string;
    amountPaise: number;
  }
): MoneyMovement {
  return {
    createdAt: `${overrides.date}T10:00:00.000Z`,
    ...overrides,
  };
}

function evaluateScenario(params: {
  todayDate: string;
  monthlyBudgetPaise: number;
  cycleStartDay?: number;
  pots: MoneyPot[];
  movements?: MoneyMovement[];
  expenses?: Expense[];
}): {
  overview: MoneyOverview;
  metrics: CombinedBudgetAndMoneyMetrics;
  spentCyclePaise: number;
} {
  const cycle = getBudgetCycleRange(params.todayDate, params.cycleStartDay ?? 1);
  const expenses = params.expenses ?? [];
  const movements = params.movements ?? [];
  const spentCyclePaise = expenses
    .filter((e) => isDateInRange(e.date, cycle.startDate, cycle.endDate))
    .reduce((sum, e) => sum + e.amountPaise, 0);

  const overview = calculateMoneyOverview({
    pots: params.pots,
    movements,
    expenses,
    todayDate: params.todayDate,
  });

  const metrics = calculateBudgetAndMoneyMetrics({
    monthlyBudgetPaise: params.monthlyBudgetPaise,
    spentCyclePaise,
    cycle,
    todayDate: params.todayDate,
    moneyOverview: overview,
  });

  return { overview, metrics, spentCyclePaise };
}

export function runMoneySelfTests(): MoneySelfTestResult[] {
  const results: MoneySelfTestResult[] = [];

  // 1. No pots: existing numbers unchanged
  {
    const { metrics } = evaluateScenario({
      todayDate: '2026-12-22', // 10 days left in Dec (22..31)
      monthlyBudgetPaise: 818_000,
      pots: [],
      expenses: [
        makeExpense({ id: 'e1', date: '2026-12-05', amountPaise: 218_000 }),
      ],
    });
    const passed =
      !metrics.hasPots &&
      metrics.remainingPaise === 600_000 &&
      metrics.daysLeft === 10 &&
      metrics.safePerDayPaise === 60_000 &&
      !metrics.limitedByBalance &&
      !metrics.isShortfall;
    results.push({
      id: 'money-no-pots',
      label: 'No pots: existing budget numbers unchanged',
      expectedSummary: 'Budget left ₹6,000 · Safe ₹600/day · 10 days left · hasPots=false',
      actualSummary: `Budget left ${formatInr(metrics.remainingPaise)} · Safe ${formatInr(metrics.safePerDayPaise)}/day · ${metrics.daysLeft} days left · hasPots=${metrics.hasPots}`,
      passed,
    });
  }

  // 2. Anchored account minus later expenses
  {
    const main = makePot({
      id: 'main',
      name: 'Main account',
      isDefault: true,
      anchorBalancePaise: 500_000,
      anchorDate: '2026-12-01',
    });
    const { overview } = evaluateScenario({
      todayDate: '2026-12-05',
      monthlyBudgetPaise: 800_000,
      pots: [main],
      expenses: [
        makeExpense({ id: 'e1', date: '2026-12-02', amountPaise: 35_000 }),
        makeExpense({ id: 'e2', date: '2026-12-04', amountPaise: 15_000 }),
      ],
    });
    const passed = overview.remainingBalancePaise === 450_000;
    results.push({
      id: 'money-anchored-minus-expenses',
      label: 'Anchored account minus later expenses',
      expectedSummary: 'Remaining balance ₹4,500 (₹5,000 − ₹350 − ₹150)',
      actualSummary: `Remaining balance ${formatInr(overview.remainingBalancePaise)}`,
      passed,
    });
  }

  // 3. Transfer account -> cash leaves total unchanged & never counts as Spent
  {
    const main = makePot({
      id: 'main',
      name: 'Main account',
      isDefault: true,
      anchorBalancePaise: 500_000,
      anchorDate: '2026-12-01',
    });
    const cash = makePot({
      id: 'cash',
      name: 'Cash',
      kind: 'cash',
      anchorBalancePaise: 50_000,
      anchorDate: '2026-12-01',
    });
    const { overview, spentCyclePaise } = evaluateScenario({
      todayDate: '2026-12-05',
      monthlyBudgetPaise: 800_000,
      pots: [main, cash],
      movements: [
        makeMovement({
          id: 'm1',
          date: '2026-12-03',
          type: 'transfer',
          fromPotId: 'main',
          toPotId: 'cash',
          amountPaise: 100_000,
          note: 'ATM withdrawal',
        }),
      ],
    });
    const mainBal = overview.potBalances.find((p) => p.pot.id === 'main')?.balancePaise ?? 0;
    const cashBal = overview.potBalances.find((p) => p.pot.id === 'cash')?.balancePaise ?? 0;
    const passed =
      mainBal === 400_000 &&
      cashBal === 150_000 &&
      overview.remainingBalancePaise === 550_000 &&
      spentCyclePaise === 0;
    results.push({
      id: 'money-transfer-total-unchanged',
      label: 'Transfer account → cash leaves total & Spent unchanged',
      expectedSummary: 'Main ₹4,000 · Cash ₹1,500 · Remaining ₹5,500 · Spent ₹0',
      actualSummary: `Main ${formatInr(mainBal)} · Cash ${formatInr(cashBal)} · Remaining ${formatInr(overview.remainingBalancePaise)} · Spent ${formatInr(spentCyclePaise)}`,
      passed,
    });
  }

  // 4. Savings excluded from Remaining balance (shown in Set aside)
  {
    const main = makePot({
      id: 'main',
      name: 'Main account',
      isDefault: true,
      anchorBalancePaise: 400_000,
      spendable: true,
    });
    const savings = makePot({
      id: 'sav',
      name: 'Savings',
      kind: 'savings',
      anchorBalancePaise: 1_000_000,
      spendable: false,
    });
    const { overview } = evaluateScenario({
      todayDate: '2026-12-05',
      monthlyBudgetPaise: 800_000,
      pots: [main, savings],
    });
    const passed =
      overview.remainingBalancePaise === 400_000 && overview.setAsidePaise === 1_000_000;
    results.push({
      id: 'money-savings-excluded',
      label: 'Savings excluded from Remaining balance',
      expectedSummary: 'Remaining ₹4,000 · Set aside ₹10,000',
      actualSummary: `Remaining ${formatInr(overview.remainingBalancePaise)} · Set aside ${formatInr(overview.setAsidePaise)}`,
      passed,
    });
  }

  // 5. Expense paid from Cash reduces Cash only
  {
    const main = makePot({
      id: 'main',
      name: 'Main account',
      isDefault: true,
      anchorBalancePaise: 400_000,
    });
    const cash = makePot({
      id: 'cash',
      name: 'Cash',
      kind: 'cash',
      anchorBalancePaise: 100_000,
    });
    const { overview } = evaluateScenario({
      todayDate: '2026-12-05',
      monthlyBudgetPaise: 800_000,
      pots: [main, cash],
      expenses: [
        makeExpense({ id: 'e1', date: '2026-12-03', amountPaise: 20_000, potId: 'cash' }),
      ],
    });
    const mainBal = overview.potBalances.find((p) => p.pot.id === 'main')?.balancePaise ?? 0;
    const cashBal = overview.potBalances.find((p) => p.pot.id === 'cash')?.balancePaise ?? 0;
    const passed =
      mainBal === 400_000 && cashBal === 80_000 && overview.remainingBalancePaise === 480_000;
    results.push({
      id: 'money-expense-cash-only',
      label: 'Expense paid from Cash reduces Cash only',
      expectedSummary: 'Main ₹4,000 · Cash ₹800 · Remaining ₹4,800',
      actualSummary: `Main ${formatInr(mainBal)} · Cash ${formatInr(cashBal)} · Remaining ${formatInr(overview.remainingBalancePaise)}`,
      passed,
    });
  }

  // 6. Back-dated expense before anchor ignored
  {
    const main = makePot({
      id: 'main',
      name: 'Main account',
      isDefault: true,
      anchorBalancePaise: 500_000,
      anchorDate: '2026-12-05',
      anchorSetAt: '2026-12-05T10:00:00.000Z',
    });
    const { overview } = evaluateScenario({
      todayDate: '2026-12-06',
      monthlyBudgetPaise: 800_000,
      pots: [main],
      expenses: [
        makeExpense({ id: 'e1', date: '2026-12-04', amountPaise: 40_000 }),
      ],
    });
    const passed = overview.remainingBalancePaise === 500_000;
    results.push({
      id: 'money-backdated-ignored',
      label: 'Back-dated expense before anchor ignored',
      expectedSummary: 'Remaining balance ₹5,000 (Dec 4 expense ignored)',
      actualSummary: `Remaining balance ${formatInr(overview.remainingBalancePaise)}`,
      passed,
    });
  }

  // 7. Same-day created-after-anchor counted; created-before-anchor ignored
  {
    const main = makePot({
      id: 'main',
      name: 'Main account',
      isDefault: true,
      anchorBalancePaise: 500_000,
      anchorDate: '2026-12-05',
      anchorSetAt: '2026-12-05T10:00:00.000Z',
    });
    const { overview } = evaluateScenario({
      todayDate: '2026-12-05',
      monthlyBudgetPaise: 800_000,
      pots: [main],
      expenses: [
        makeExpense({
          id: 'before',
          date: '2026-12-05',
          amountPaise: 10_000,
          createdAt: '2026-12-05T09:00:00.000Z',
        }),
        makeExpense({
          id: 'after',
          date: '2026-12-05',
          amountPaise: 25_000,
          createdAt: '2026-12-05T11:00:00.000Z',
        }),
      ],
    });
    const passed = overview.remainingBalancePaise === 475_000;
    results.push({
      id: 'money-same-day-after-anchor',
      label: 'Same-day expense created after anchor counted (earlier ignored)',
      expectedSummary: 'Remaining balance ₹4,750 (₹5,000 − ₹250)',
      actualSummary: `Remaining balance ${formatInr(overview.remainingBalancePaise)}`,
      passed,
    });
  }

  // 8. Future-dated expense ignored until its date
  {
    const main = makePot({
      id: 'main',
      name: 'Main account',
      isDefault: true,
      anchorBalancePaise: 500_000,
      anchorDate: '2026-12-01',
    });
    const { overview } = evaluateScenario({
      todayDate: '2026-12-05',
      monthlyBudgetPaise: 800_000,
      pots: [main],
      expenses: [
        makeExpense({ id: 'future', date: '2026-12-08', amountPaise: 80_000 }),
      ],
    });
    const passed = overview.remainingBalancePaise === 500_000;
    results.push({
      id: 'money-future-expense-ignored',
      label: 'Future-dated expense ignored until its date',
      expectedSummary: 'Remaining balance ₹5,000 (Dec 8 expense ignored on Dec 5)',
      actualSummary: `Remaining balance ${formatInr(overview.remainingBalancePaise)}`,
      passed,
    });
  }

  // 9. Safe-per-day limited by balance
  {
    const main = makePot({
      id: 'main',
      name: 'Main account',
      isDefault: true,
      anchorBalancePaise: 300_000,
      anchorDate: '2026-12-01',
    });
    const { metrics } = evaluateScenario({
      todayDate: '2026-12-22', // 10 days left
      monthlyBudgetPaise: 818_000,
      pots: [main],
      expenses: [
        // Dated before anchor so balance remains ₹3,000 while cycle spent is ₹2,180
        makeExpense({
          id: 'e1',
          date: '2026-12-01',
          amountPaise: 218_000,
          createdAt: '2026-12-01T07:00:00.000Z',
        }),
      ],
    });
    const passed =
      metrics.remainingPaise === 600_000 &&
      metrics.remainingBalancePaise === 300_000 &&
      metrics.safePerDayPaise === 30_000 &&
      metrics.limitedByBalance === true;
    results.push({
      id: 'money-safe-limited-by-balance',
      label: 'Safe-per-day limited by lower balance',
      expectedSummary: 'Budget left ₹6,000 · Balance ₹3,000 · Safe ₹300/day · Limited by balance',
      actualSummary: `Budget left ${formatInr(metrics.remainingPaise)} · Balance ${formatInr(metrics.remainingBalancePaise)} · Safe ${formatInr(metrics.safePerDayPaise)}/day · limited=${metrics.limitedByBalance}`,
      passed,
    });
  }

  // 10. Shortfall warning
  {
    const main = makePot({
      id: 'main',
      name: 'Main account',
      isDefault: true,
      anchorBalancePaise: 425_000,
      anchorDate: '2026-12-05',
      anchorSetAt: '2026-12-05T10:00:00.000Z',
    });
    const { metrics } = evaluateScenario({
      todayDate: '2026-12-10',
      monthlyBudgetPaise: 800_000,
      pots: [main],
      expenses: [
        makeExpense({ id: 'e1', date: '2026-12-02', amountPaise: 200_000 }),
      ],
    });
    const passed =
      metrics.remainingPaise === 600_000 &&
      metrics.isShortfall === true &&
      metrics.shortfallPaise === 175_000;
    results.push({
      id: 'money-shortfall-warning',
      label: 'Shortfall warning when balance < Budget left',
      expectedSummary: 'Shortfall ₹1,750 (Balance ₹4,250 vs Budget left ₹6,000)',
      actualSummary: `isShortfall=${metrics.isShortfall} · Shortfall ${formatInr(metrics.shortfallPaise)}`,
      passed,
    });
  }

  // 11. Archived pot excluded
  {
    const main = makePot({
      id: 'main',
      name: 'Main account',
      isDefault: true,
      anchorBalancePaise: 300_000,
    });
    const oldWallet = makePot({
      id: 'old',
      name: 'Old wallet',
      kind: 'cash',
      anchorBalancePaise: 200_000,
      archived: true,
    });
    const { overview } = evaluateScenario({
      todayDate: '2026-12-05',
      monthlyBudgetPaise: 800_000,
      pots: [main, oldWallet],
    });
    const passed =
      overview.remainingBalancePaise === 300_000 &&
      overview.activePotBalances.length === 1 &&
      overview.archivedPots.length === 1;
    results.push({
      id: 'money-archived-excluded',
      label: 'Archived pot excluded from Remaining balance',
      expectedSummary: 'Remaining ₹3,000 · 1 active pot · 1 archived',
      actualSummary: `Remaining ${formatInr(overview.remainingBalancePaise)} · ${overview.activePotBalances.length} active · ${overview.archivedPots.length} archived`,
      passed,
    });
  }

  // 12. Paise rounding (exact integer floor, no float drift)
  {
    const main = makePot({
      id: 'main',
      name: 'Main account',
      isDefault: true,
      anchorBalancePaise: 10_000, // ₹100.00
    });
    const { metrics } = evaluateScenario({
      todayDate: '2026-12-29', // 3 days left (29, 30, 31)
      monthlyBudgetPaise: 20_000,
      pots: [main],
    });
    const passed = metrics.daysLeft === 3 && metrics.safePerDayPaise === 3333;
    results.push({
      id: 'money-paise-rounding',
      label: 'Paise rounding floors exact integer paise (₹100 ÷ 3 days)',
      expectedSummary: '3 days left · Safe ₹33.33/day (3333 paise)',
      actualSummary: `${metrics.daysLeft} days left · Safe ${formatInr(metrics.safePerDayPaise)}/day (${metrics.safePerDayPaise} paise)`,
      passed,
    });
  }

  // 13. Cycle boundary (custom start day 10 on last day Dec 9)
  {
    const main = makePot({
      id: 'main',
      name: 'Main account',
      isDefault: true,
      anchorBalancePaise: 500_000,
      anchorDate: '2026-11-10',
    });
    const { metrics, spentCyclePaise } = evaluateScenario({
      todayDate: '2026-12-09', // Last day of Nov 10 – Dec 9 cycle -> daysLeft = 1
      monthlyBudgetPaise: 300_000,
      cycleStartDay: 10,
      pots: [main],
      expenses: [
        makeExpense({ id: 'prev-cycle', date: '2026-11-09', amountPaise: 50_000 }),
        makeExpense({ id: 'in-cycle', date: '2026-12-09', amountPaise: 100_000 }),
      ],
    });
    const passed =
      spentCyclePaise === 100_000 &&
      metrics.daysLeft === 1 &&
      metrics.remainingPaise === 200_000 &&
      metrics.safePerDayPaise === 200_000;
    results.push({
      id: 'money-cycle-boundary',
      label: 'Cycle boundary (start day 10, last day Dec 9)',
      expectedSummary: 'Spent ₹1,000 · 1 day left · Budget left ₹2,000 · Safe ₹2,000/day',
      actualSummary: `Spent ${formatInr(spentCyclePaise)} · ${metrics.daysLeft} day left · Budget left ${formatInr(metrics.remainingPaise)} · Safe ${formatInr(metrics.safePerDayPaise)}/day`,
      passed,
    });
  }

  // 14. Negative balance shown clearly & clamps safe-per-day to ₹0
  {
    const main = makePot({
      id: 'main',
      name: 'Main account',
      isDefault: true,
      anchorBalancePaise: 20_000, // ₹200
      anchorDate: '2026-12-01',
    });
    const { overview, metrics } = evaluateScenario({
      todayDate: '2026-12-22', // 10 days left
      monthlyBudgetPaise: 200_000, // ₹2,000
      pots: [main],
      expenses: [
        makeExpense({ id: 'e1', date: '2026-12-05', amountPaise: 50_000 }), // ₹500
      ],
    });
    // Balance = 200 - 500 = -300 (-30_000 paise); Budget left = 2000 - 500 = 1500 (150_000 paise)
    // Shortfall = 1500 - (-300) = 1800 (180_000 paise)
    const passed =
      overview.remainingBalancePaise === -30_000 &&
      metrics.safePerDayPaise === 0 &&
      metrics.limitedByBalance === true &&
      metrics.isShortfall === true &&
      metrics.shortfallPaise === 180_000;
    results.push({
      id: 'money-negative-balance',
      label: 'Negative balance preserved clearly & clamps safe/day to ₹0',
      expectedSummary: 'Remaining -₹300 · Safe ₹0/day · Shortfall ₹1,800',
      actualSummary: `Remaining ${formatInr(overview.remainingBalancePaise)} · Safe ${formatInr(metrics.safePerDayPaise)}/day · Shortfall ${formatInr(metrics.shortfallPaise)}`,
      passed,
    });
  }

  return results;
}
