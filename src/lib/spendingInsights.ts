import type { CategoryBudgetMap, Expense, RecurringBill } from '../types/models';
import {
  daysBetweenIso,
  getBudgetCycleKey,
  getBudgetCycleRange,
  subtractDaysIso,
  type BudgetCycleRange,
} from '../utils/dates';
import { formatInr } from '../utils/money';
import { countDaysInclusive } from './summary';

export const PACE_WINDOW_DAYS = 14;
export const PACE_ONE_OFF_THRESHOLD_PAISE = 100_000; // ₹1,000 (strictly > ₹1,000 excluded)
export const PACE_MIN_DAY_OF_CYCLE = 4; // Hidden on days 1, 2, and 3
export const PACE_EXCLUDED_CATEGORY_LOWER = 'rent & bills';

export const CATEGORY_BUDGET_WARNING_PERCENT = 80;
export const CATEGORY_BUDGET_OVER_PERCENT = 100;

export const BACKUP_NUDGE_INTERVAL_DAYS = 30;
export const BACKUP_NUDGE_SNOOZE_DAYS = 7;

export type SpendingPaceStatus = 'under' | 'over' | 'on-track';

export interface SpendingPaceEstimate {
  visible: boolean;
  hiddenReason?: 'early-cycle' | 'no-budget' | 'out-of-cycle';
  dayNumberInCycle: number;
  windowStartDate: string;
  windowEndDate: string;
  qualifyingTotalPaise: number;
  qualifyingCount: number;
  excludedCount: number;
  typicalDailyPaise: number;
  daysLeft: number;
  spentCyclePaise: number;
  projectedTotalPaise: number;
  monthlyBudgetPaise: number;
  deltaFromBudgetPaise: number; // > 0 over budget, < 0 under budget, 0 right on budget
  status: SpendingPaceStatus;
}

/**
 * Estimates end-of-cycle spend from the last 14 days' typical daily spend:
 * - Typical daily spend = average of the last 14 days ([today - 13, today] / 14),
 *   excluding the "Rent & Bills" category and any single expense strictly over ₹1,000.
 * - Projected cycle total = spentCyclePaise + typicalDailyPaise * daysLeft.
 * - Hidden in the first 3 days of a cycle (days 1..3) or when no budget is set.
 */
export function calculateSpendingPace(params: {
  expenses: ReadonlyArray<Expense>;
  cycle: BudgetCycleRange;
  todayDate: string;
  spentCyclePaise: number;
  monthlyBudgetPaise: number;
  daysLeft: number;
}): SpendingPaceEstimate {
  const { expenses, cycle, todayDate } = params;
  const spentCyclePaise = Math.max(0, Math.round(params.spentCyclePaise));
  const monthlyBudgetPaise = Math.max(0, Math.round(params.monthlyBudgetPaise));
  const daysLeft = Math.max(0, Math.floor(params.daysLeft));
  const windowStartDate = subtractDaysIso(todayDate, PACE_WINDOW_DAYS - 1);
  const windowEndDate = todayDate;

  const isInCycle = todayDate >= cycle.startDate && todayDate <= cycle.endDate;
  const dayNumberInCycle = isInCycle ? countDaysInclusive(cycle.startDate, todayDate) : 0;

  let qualifyingTotalPaise = 0;
  let qualifyingCount = 0;
  let excludedCount = 0;

  for (const expense of expenses) {
    if (expense.date < windowStartDate || expense.date > windowEndDate) continue;
    if (expense.amountPaise <= 0) continue;

    const isRentAndBills =
      expense.category.trim().toLowerCase() === PACE_EXCLUDED_CATEGORY_LOWER;
    const isLargeOneOff = expense.amountPaise > PACE_ONE_OFF_THRESHOLD_PAISE;

    if (isRentAndBills || isLargeOneOff) {
      excludedCount += 1;
      continue;
    }

    qualifyingTotalPaise += expense.amountPaise;
    qualifyingCount += 1;
  }

  const typicalDailyPaise = Math.round(qualifyingTotalPaise / PACE_WINDOW_DAYS);
  const projectedTotalPaise = spentCyclePaise + typicalDailyPaise * daysLeft;
  const deltaFromBudgetPaise = projectedTotalPaise - monthlyBudgetPaise;
  const status: SpendingPaceStatus =
    deltaFromBudgetPaise > 0 ? 'over' : deltaFromBudgetPaise < 0 ? 'under' : 'on-track';

  let hiddenReason: SpendingPaceEstimate['hiddenReason'];
  if (!isInCycle) {
    hiddenReason = 'out-of-cycle';
  } else if (monthlyBudgetPaise <= 0) {
    hiddenReason = 'no-budget';
  } else if (dayNumberInCycle < PACE_MIN_DAY_OF_CYCLE) {
    hiddenReason = 'early-cycle';
  }

  return {
    visible: !hiddenReason,
    hiddenReason,
    dayNumberInCycle,
    windowStartDate,
    windowEndDate,
    qualifyingTotalPaise,
    qualifyingCount,
    excludedCount,
    typicalDailyPaise,
    daysLeft,
    spentCyclePaise,
    projectedTotalPaise,
    monthlyBudgetPaise,
    deltaFromBudgetPaise,
    status,
  };
}

export type ChangeDirection = 'up' | 'down' | 'same';

export interface CategoryComparisonRow {
  category: string;
  currentPaise: number;
  previousPaise: number;
  deltaPaise: number;
  percentChange: number | null; // null when previousPaise === 0
  direction: ChangeDirection;
  isNew: boolean;
  isDropped: boolean;
}

export interface CycleComparisonResult {
  hasPreviousData: boolean;
  currentTotalPaise: number;
  previousTotalPaise: number;
  totalDeltaPaise: number;
  totalPercentChange: number | null;
  totalDirection: ChangeDirection;
  categories: CategoryComparisonRow[];
  biggestChanges: CategoryComparisonRow[];
}

/**
 * Compares the selected cycle against the immediately preceding cycle for total
 * spend and per-category spend, surfacing up/down amounts, percentage changes,
 * and the top movers ("biggest changes").
 */
export function computeCycleComparison(params: {
  currentExpenses: ReadonlyArray<Expense>;
  previousExpenses: ReadonlyArray<Expense>;
}): CycleComparisonResult {
  const currentByCat = new Map<string, number>();
  const previousByCat = new Map<string, number>();

  let currentTotalPaise = 0;
  for (const exp of params.currentExpenses) {
    if (exp.amountPaise <= 0) continue;
    currentTotalPaise += exp.amountPaise;
    const cat = exp.category || 'Other';
    currentByCat.set(cat, (currentByCat.get(cat) ?? 0) + exp.amountPaise);
  }

  let previousTotalPaise = 0;
  for (const exp of params.previousExpenses) {
    if (exp.amountPaise <= 0) continue;
    previousTotalPaise += exp.amountPaise;
    const cat = exp.category || 'Other';
    previousByCat.set(cat, (previousByCat.get(cat) ?? 0) + exp.amountPaise);
  }

  const hasPreviousData = previousTotalPaise > 0;
  const totalDeltaPaise = currentTotalPaise - previousTotalPaise;
  const totalPercentChange =
    previousTotalPaise > 0
      ? Math.round((totalDeltaPaise / previousTotalPaise) * 100)
      : null;
  const totalDirection: ChangeDirection =
    totalDeltaPaise > 0 ? 'up' : totalDeltaPaise < 0 ? 'down' : 'same';

  const allCategories = new Set<string>([...currentByCat.keys(), ...previousByCat.keys()]);
  const categories: CategoryComparisonRow[] = Array.from(allCategories)
    .map((category) => {
      const currentPaise = currentByCat.get(category) ?? 0;
      const previousPaise = previousByCat.get(category) ?? 0;
      const deltaPaise = currentPaise - previousPaise;
      const percentChange =
        previousPaise > 0 ? Math.round((deltaPaise / previousPaise) * 100) : null;
      const direction: ChangeDirection =
        deltaPaise > 0 ? 'up' : deltaPaise < 0 ? 'down' : 'same';

      return {
        category,
        currentPaise,
        previousPaise,
        deltaPaise,
        percentChange,
        direction,
        isNew: previousPaise === 0 && currentPaise > 0,
        isDropped: currentPaise === 0 && previousPaise > 0,
      };
    })
    .sort((a, b) => {
      const absDiff = Math.abs(b.deltaPaise) - Math.abs(a.deltaPaise);
      if (absDiff !== 0) return absDiff;
      if (b.currentPaise !== a.currentPaise) return b.currentPaise - a.currentPaise;
      return a.category.localeCompare(b.category);
    });

  const biggestChanges = categories.filter((row) => row.deltaPaise !== 0).slice(0, 3);

  return {
    hasPreviousData,
    currentTotalPaise,
    previousTotalPaise,
    totalDeltaPaise,
    totalPercentChange,
    totalDirection,
    categories,
    biggestChanges,
  };
}

export type CategoryBudgetStatusLevel = 'ok' | 'warning' | 'over';

export interface CategoryBudgetStatus {
  category: string;
  spentPaise: number;
  limitPaise: number;
  remainingPaise: number; // >= 0 when under limit, 0 when at/over
  overByPaise: number; // > 0 when strictly over limit
  percentUsed: number; // 0..99 when under limit, >= 100 when at/over limit
  progressPercent: number; // 0..100 for bar width
  status: CategoryBudgetStatusLevel;
  statusLabel: string;
}

export interface CategoryBudgetEvaluation {
  rows: CategoryBudgetStatus[];
  byCategory: Map<string, CategoryBudgetStatus>;
  alertChips: CategoryBudgetStatus[]; // Categories at >= 80% or >= 100%
}

/**
 * Evaluates optional per-category spending limits against cycle expenses.
 * Exact integer threshold math:
 * - < 80%  -> 'ok' (e.g. 79% is 'ok')
 * - >= 80% and < 100% -> 'warning'
 * - >= 100% -> 'over'
 */
export function evaluateCategoryBudgets(params: {
  expenses: ReadonlyArray<Expense>;
  categoryBudgets: CategoryBudgetMap;
}): CategoryBudgetEvaluation {
  const spentByLower = new Map<string, number>();
  for (const exp of params.expenses) {
    if (exp.amountPaise <= 0) continue;
    const key = (exp.category || 'Other').trim().toLowerCase();
    spentByLower.set(key, (spentByLower.get(key) ?? 0) + exp.amountPaise);
  }

  const rows: CategoryBudgetStatus[] = [];
  const byCategory = new Map<string, CategoryBudgetStatus>();

  for (const [category, rawLimit] of Object.entries(params.categoryBudgets)) {
    const limitPaise = Math.round(rawLimit);
    if (!Number.isFinite(limitPaise) || limitPaise <= 0) continue;

    const spentPaise = spentByLower.get(category.trim().toLowerCase()) ?? 0;
    const isAtOrOver = spentPaise >= limitPaise;
    const isWarning = !isAtOrOver && spentPaise * 100 >= limitPaise * CATEGORY_BUDGET_WARNING_PERCENT;

    const status: CategoryBudgetStatusLevel = isAtOrOver
      ? 'over'
      : isWarning
        ? 'warning'
        : 'ok';

    const percentUsed = isAtOrOver
      ? Math.max(100, Math.round((spentPaise / limitPaise) * 100))
      : Math.min(99, Math.floor((spentPaise * 100) / limitPaise));

    const progressPercent = Math.min(100, Math.max(0, (spentPaise / limitPaise) * 100));
    const remainingPaise = Math.max(0, limitPaise - spentPaise);
    const overByPaise = Math.max(0, spentPaise - limitPaise);

    const statusLabel =
      overByPaise > 0
        ? `Over by ${formatInr(overByPaise)}`
        : isAtOrOver
          ? 'Limit reached (100%)'
          : isWarning
            ? `${percentUsed}% used · Near limit`
            : `${percentUsed}% used`;

    const row: CategoryBudgetStatus = {
      category,
      spentPaise,
      limitPaise,
      remainingPaise,
      overByPaise,
      percentUsed,
      progressPercent,
      status,
      statusLabel,
    };

    rows.push(row);
    byCategory.set(category.trim().toLowerCase(), row);
  }

  const severityRank: Record<CategoryBudgetStatusLevel, number> = {
    over: 0,
    warning: 1,
    ok: 2,
  };

  rows.sort((a, b) => {
    if (severityRank[a.status] !== severityRank[b.status]) {
      return severityRank[a.status] - severityRank[b.status];
    }
    if (b.percentUsed !== a.percentUsed) return b.percentUsed - a.percentUsed;
    if (b.spentPaise !== a.spentPaise) return b.spentPaise - a.spentPaise;
    return a.category.localeCompare(b.category);
  });

  const alertChips = rows.filter((row) => row.status === 'over' || row.status === 'warning');

  return { rows, byCategory, alertChips };
}

function daysInCalendarMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Computes the YYYY-MM-DD due date for a recurring bill (dayOfMonth 1..31)
 * within the given budget cycle, clamping to the last day of shorter months
 * (e.g. day 31 in Feb -> Feb 28/29).
 */
export function getRecurringBillDueDateInCycle(
  dayOfMonth: number,
  cycle: BudgetCycleRange
): string {
  const safeDay = Math.max(1, Math.min(31, Math.floor(dayOfMonth)));

  if (cycle.cycleStartDay === 1) {
    const maxDay = daysInCalendarMonth(cycle.anchorYear, cycle.anchorMonth);
    const clamped = Math.min(safeDay, maxDay);
    return `${cycle.anchorYear}-${pad2(cycle.anchorMonth)}-${pad2(clamped)}`;
  }

  if (safeDay >= cycle.cycleStartDay) {
    const maxDay = daysInCalendarMonth(cycle.anchorYear, cycle.anchorMonth);
    const clamped = Math.min(safeDay, maxDay);
    return `${cycle.anchorYear}-${pad2(cycle.anchorMonth)}-${pad2(clamped)}`;
  }

  const endYear = cycle.anchorMonth === 12 ? cycle.anchorYear + 1 : cycle.anchorYear;
  const endMonth = cycle.anchorMonth === 12 ? 1 : cycle.anchorMonth + 1;
  const maxDay = daysInCalendarMonth(endYear, endMonth);
  const clamped = Math.min(safeDay, maxDay);
  return `${endYear}-${pad2(endMonth)}-${pad2(clamped)}`;
}

export type RecurringBillCycleState = 'due' | 'upcoming' | 'logged' | 'skipped' | 'paused';

export interface EvaluatedRecurringBill {
  bill: RecurringBill;
  dueDate: string; // YYYY-MM-DD in this cycle
  state: RecurringBillCycleState;
  isOverdue: boolean;
  daysOverdue: number;
}

export interface RecurringBillsEvaluation {
  cycleKey: string;
  dueBills: EvaluatedRecurringBill[];
  upcomingBills: EvaluatedRecurringBill[];
  doneBills: EvaluatedRecurringBill[];
  byId: Map<string, EvaluatedRecurringBill>;
}

/**
 * Evaluates all recurring bills for the active budget cycle:
 * - Active bills whose dueDate <= todayDate and not logged or skipped this cycle appear in dueBills.
 * - Uses lastLoggedCycle / lastSkippedCycle === cycleKey to prevent duplicates.
 * - Never creates any expenses automatically.
 */
export function evaluateRecurringBills(params: {
  bills: ReadonlyArray<RecurringBill>;
  cycle: BudgetCycleRange;
  todayDate: string;
}): RecurringBillsEvaluation {
  const cycleKey = getBudgetCycleKey(params.cycle);
  const dueBills: EvaluatedRecurringBill[] = [];
  const upcomingBills: EvaluatedRecurringBill[] = [];
  const doneBills: EvaluatedRecurringBill[] = [];
  const byId = new Map<string, EvaluatedRecurringBill>();

  for (const bill of params.bills) {
    const dueDate = getRecurringBillDueDateInCycle(bill.dayOfMonth, params.cycle);
    let state: RecurringBillCycleState;

    if (!bill.active) {
      state = 'paused';
    } else if (bill.lastLoggedCycle === cycleKey) {
      state = 'logged';
    } else if (bill.lastSkippedCycle === cycleKey) {
      state = 'skipped';
    } else if (dueDate <= params.todayDate) {
      state = 'due';
    } else {
      state = 'upcoming';
    }

    const isOverdue = state === 'due' && dueDate < params.todayDate;
    const daysOverdue = isOverdue ? Math.max(1, daysBetweenIso(dueDate, params.todayDate)) : 0;

    const evaluated: EvaluatedRecurringBill = {
      bill,
      dueDate,
      state,
      isOverdue,
      daysOverdue,
    };

    byId.set(bill.id, evaluated);

    if (state === 'due') {
      dueBills.push(evaluated);
    } else if (state === 'upcoming') {
      upcomingBills.push(evaluated);
    } else if (state === 'logged' || state === 'skipped') {
      doneBills.push(evaluated);
    }
  }

  dueBills.sort((a, b) => {
    if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
    return a.bill.name.localeCompare(b.bill.name);
  });

  upcomingBills.sort((a, b) => {
    if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
    return a.bill.name.localeCompare(b.bill.name);
  });

  return { cycleKey, dueBills, upcomingBills, doneBills, byId };
}

export interface BackupNudgeStatus {
  show: boolean;
  daysSinceBackup: number | null;
}

/**
 * Shows the dismissible "Back up your data" banner when:
 * - User has at least one expense recorded,
 * - Banner is not currently snoozed (todayDate < backupNudgeSnoozedUntil), and
 * - User has never exported/backed up OR it has been >= 30 days since lastBackupAt.
 */
export function shouldShowBackupNudge(params: {
  todayDate: string;
  lastBackupAt?: string;
  backupNudgeSnoozedUntil?: string;
  hasExpenses: boolean;
}): BackupNudgeStatus {
  if (!params.hasExpenses) {
    return { show: false, daysSinceBackup: null };
  }

  const daysSinceBackup = params.lastBackupAt
    ? Math.max(0, daysBetweenIso(params.lastBackupAt, params.todayDate))
    : null;

  if (params.backupNudgeSnoozedUntil && params.todayDate < params.backupNudgeSnoozedUntil) {
    return { show: false, daysSinceBackup };
  }

  if (daysSinceBackup === null) {
    return { show: true, daysSinceBackup: null };
  }

  return {
    show: daysSinceBackup >= BACKUP_NUDGE_INTERVAL_DAYS,
    daysSinceBackup,
  };
}

export interface SpendingControlSelfTestResult {
  id: string;
  label: string;
  passed: boolean;
  expectedSummary: string;
  actualSummary: string;
}

export const SPENDING_CONTROL_SELF_TEST_COUNT = 8;

function makeTestExpense(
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
    createdAt: `${date}T10:00:00.000Z`,
    updatedAt: `${date}T10:00:00.000Z`,
  };
}

/**
 * In-app self-test cases for Settings -> Developer -> Run self-test covering:
 * - Spending pace (with/without one-offs > ₹1,000, Rent & Bills excluded, first 3 days hidden)
 * - Cycle comparison (normal deltas + missing previous cycle)
 * - Category budget thresholds (79% ok, 80% warning, 100% over)
 * - Recurring bills (due/overdue/future, skip, duplicate prevention via lastLoggedCycle, month-end clamp)
 * - Backup nudge (30-day rule & 7-day snooze)
 */
export function runSpendingControlSelfTests(): SpendingControlSelfTestResult[] {
  const results: SpendingControlSelfTestResult[] = [];
  const decCycle = getBudgetCycleRange('2026-12-10', 1);

  // 1. Pace excluding Rent & Bills and > ₹1,000 one-offs (while keeping == ₹1,000)
  {
    const expenses: Expense[] = [
      makeTestExpense('p1', '2026-12-01', 'Hostel Rent', 500_000, 'Rent & Bills'), // excluded (Rent & Bills)
      makeTestExpense('p2', '2026-12-04', 'Shoes', 150_000, 'Shopping'), // excluded (> ₹1,000)
      makeTestExpense('p3', '2026-12-05', 'Grocery bulk', 100_000, 'Groceries'), // included (== ₹1,000)
      makeTestExpense('p4', '2026-12-08', 'Meals', 40_000, 'Mess & Meals'), // included (₹400)
    ];
    // Qualifying 14-day total = ₹1,400 -> typicalDaily = ₹100/day (10,000 paise)
    // spentCycle = ₹2,000, daysLeft = 22, budget = ₹5,000
    // projected = 2,000 + 100 * 22 = ₹4,200 -> ₹800 under budget
    const pace = calculateSpendingPace({
      expenses,
      cycle: decCycle,
      todayDate: '2026-12-10',
      spentCyclePaise: 200_000,
      monthlyBudgetPaise: 500_000,
      daysLeft: 22,
    });
    const passed =
      pace.visible &&
      pace.typicalDailyPaise === 10_000 &&
      pace.projectedTotalPaise === 420_000 &&
      pace.deltaFromBudgetPaise === -80_000 &&
      pace.status === 'under' &&
      pace.excludedCount === 2;
    results.push({
      id: 'pace-exclusions',
      label: 'Pace excludes Rent & Bills and >₹1,000 one-offs (keeps ₹1,000)',
      passed,
      expectedSummary: '₹100/day · Projected ₹4,200 · ₹800 under · 2 excluded',
      actualSummary: `${formatInr(pace.typicalDailyPaise)}/day · Projected ${formatInr(pace.projectedTotalPaise)} · ${formatInr(Math.abs(pace.deltaFromBudgetPaise))} ${pace.status} · ${pace.excludedCount} excluded`,
    });
  }

  // 2. Pace hidden on days 1..3 of cycle, shown on day 4
  {
    const day3 = calculateSpendingPace({
      expenses: [makeTestExpense('d1', '2026-12-02', 'Tea', 14_000, 'Snacks & Drinks')],
      cycle: decCycle,
      todayDate: '2026-12-03',
      spentCyclePaise: 14_000,
      monthlyBudgetPaise: 500_000,
      daysLeft: 29,
    });
    const day4 = calculateSpendingPace({
      expenses: [makeTestExpense('d1', '2026-12-02', 'Tea', 14_000, 'Snacks & Drinks')],
      cycle: decCycle,
      todayDate: '2026-12-04',
      spentCyclePaise: 14_000,
      monthlyBudgetPaise: 500_000,
      daysLeft: 28,
    });
    const passed = !day3.visible && day3.hiddenReason === 'early-cycle' && day4.visible;
    results.push({
      id: 'pace-early-cycle',
      label: 'Pace hides during first 3 days of cycle and appears on day 4',
      passed,
      expectedSummary: 'Day 3 hidden (early-cycle), Day 4 visible',
      actualSummary: `Day 3 ${day3.visible ? 'visible' : `hidden (${day3.hiddenReason})`}, Day 4 ${day4.visible ? 'visible' : 'hidden'}`,
    });
  }

  // 3. Cycle comparison normal up/down + biggest changes
  {
    const prev = [
      makeTestExpense('c1', '2026-11-05', 'Mess', 100_000, 'Mess & Meals'),
      makeTestExpense('c2', '2026-11-08', 'Bus', 50_000, 'Transport'),
    ];
    const curr = [
      makeTestExpense('c3', '2026-12-05', 'Mess', 150_000, 'Mess & Meals'), // +₹500 (+50%)
      makeTestExpense('c4', '2026-12-08', 'Bus', 30_000, 'Transport'), // -₹200 (-40%)
    ];
    const cmp = computeCycleComparison({ currentExpenses: curr, previousExpenses: prev });
    const passed =
      cmp.hasPreviousData &&
      cmp.totalDeltaPaise === 30_000 &&
      cmp.totalPercentChange === 20 &&
      cmp.biggestChanges[0]?.category === 'Mess & Meals' &&
      cmp.biggestChanges[0]?.percentChange === 50 &&
      cmp.biggestChanges[1]?.category === 'Transport' &&
      cmp.biggestChanges[1]?.percentChange === -40;
    results.push({
      id: 'comparison-normal',
      label: 'Cycle comparison computes total & category deltas, %, and biggest changes',
      passed,
      expectedSummary: 'Total +₹300 (+20%), top mover Mess & Meals (+50%)',
      actualSummary: `Total ${cmp.totalDeltaPaise >= 0 ? '+' : '-'}${formatInr(Math.abs(cmp.totalDeltaPaise))} (${cmp.totalPercentChange}%), top mover ${cmp.biggestChanges[0]?.category ?? 'none'} (${cmp.biggestChanges[0]?.percentChange ?? 'n/a'}%)`,
    });
  }

  // 4. Cycle comparison handles missing/empty previous cycle
  {
    const cmp = computeCycleComparison({
      currentExpenses: [makeTestExpense('m1', '2026-12-05', 'Milk', 10_000, 'Groceries')],
      previousExpenses: [],
    });
    const passed =
      !cmp.hasPreviousData &&
      cmp.totalPercentChange === null &&
      cmp.categories[0]?.isNew === true;
    results.push({
      id: 'comparison-missing-prev',
      label: 'Cycle comparison gracefully handles missing previous cycle',
      passed,
      expectedSummary: 'hasPreviousData=false, total%=null, Groceries isNew=true',
      actualSummary: `hasPreviousData=${cmp.hasPreviousData}, total%=${cmp.totalPercentChange}, isNew=${cmp.categories[0]?.isNew}`,
    });
  }

  // 5. Category budget thresholds at exact 79%, 80%, and 100%
  {
    const expenses = [
      makeTestExpense('b1', '2026-12-05', 'Snack', 79_000, 'Snacks & Drinks'), // 79% of ₹1,000 -> ok
      makeTestExpense('b2', '2026-12-06', 'Bus', 80_000, 'Transport'), // 80% of ₹1,000 -> warning
      makeTestExpense('b3', '2026-12-07', 'Milk', 100_000, 'Groceries'), // 100% of ₹1,000 -> over
    ];
    const evalRes = evaluateCategoryBudgets({
      expenses,
      categoryBudgets: {
        'Snacks & Drinks': 100_000,
        Transport: 100_000,
        Groceries: 100_000,
      },
    });
    const snacks = evalRes.byCategory.get('snacks & drinks');
    const transport = evalRes.byCategory.get('transport');
    const groceries = evalRes.byCategory.get('groceries');
    const passed =
      snacks?.status === 'ok' &&
      snacks.percentUsed === 79 &&
      transport?.status === 'warning' &&
      transport.percentUsed === 80 &&
      groceries?.status === 'over' &&
      groceries.percentUsed === 100 &&
      evalRes.alertChips.length === 2;
    results.push({
      id: 'cat-budget-thresholds',
      label: 'Category budgets trigger chips at 80% & 100%, not 79%',
      passed,
      expectedSummary: '79%=ok, 80%=warning, 100%=over (2 chips)',
      actualSummary: `${snacks?.percentUsed}%=${snacks?.status}, ${transport?.percentUsed}%=${transport?.status}, ${groceries?.percentUsed}%=${groceries?.status} (${evalRes.alertChips.length} chips)`,
    });
  }

  // 6. Recurring bill due, overdue, future, and duplicate prevention via lastLoggedCycle
  {
    const cycleKey = getBudgetCycleKey(decCycle);
    const bills: RecurringBill[] = [
      {
        id: 'r1',
        name: 'Wi-Fi',
        amountPaise: 50_000,
        category: 'Rent & Bills',
        dayOfMonth: 5,
        active: true,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      },
      {
        id: 'r2',
        name: 'Hostel Mess',
        amountPaise: 300_000,
        category: 'Mess & Meals',
        dayOfMonth: 10,
        active: true,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      },
      {
        id: 'r3',
        name: 'Already Paid Rent',
        amountPaise: 500_000,
        category: 'Rent & Bills',
        dayOfMonth: 1,
        active: true,
        lastLoggedCycle: cycleKey,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
      {
        id: 'r4',
        name: 'Skipped Gym',
        amountPaise: 80_000,
        category: 'Other',
        dayOfMonth: 2,
        active: true,
        lastSkippedCycle: cycleKey,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-12-02T00:00:00.000Z',
      },
      {
        id: 'r5',
        name: 'Future Phone Bill',
        amountPaise: 29_900,
        category: 'Rent & Bills',
        dayOfMonth: 20,
        active: true,
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-01T00:00:00.000Z',
      },
    ];
    const evalBills = evaluateRecurringBills({
      bills,
      cycle: decCycle,
      todayDate: '2026-12-10',
    });
    const dueIds = evalBills.dueBills.map((d) => d.bill.id).join(',');
    const passed =
      dueIds === 'r1,r2' &&
      evalBills.dueBills[0]?.isOverdue === true &&
      evalBills.dueBills[1]?.isOverdue === false &&
      evalBills.upcomingBills.length === 1 &&
      evalBills.doneBills.length === 2;
    results.push({
      id: 'recurring-due-dedup',
      label: 'Recurring bills surface overdue & due today while preventing duplicates',
      passed,
      expectedSummary: 'Due=[r1(overdue), r2(today)], 1 upcoming, 2 done (logged/skipped)',
      actualSummary: `Due=[${evalBills.dueBills.map((d) => `${d.bill.id}(${d.isOverdue ? 'overdue' : 'today'})`).join(', ')}], ${evalBills.upcomingBills.length} upcoming, ${evalBills.doneBills.length} done`,
    });
  }

  // 7. Recurring bill clamps day 31 in February
  {
    const febCycle = getBudgetCycleRange('2026-02-15', 1);
    const dueDate = getRecurringBillDueDateInCycle(31, febCycle);
    const passed = dueDate === '2026-02-28';
    results.push({
      id: 'recurring-feb-clamp',
      label: 'Recurring bill day 31 clamps cleanly to Feb 28 in non-leap year',
      passed,
      expectedSummary: '2026-02-28',
      actualSummary: dueDate,
    });
  }

  // 8. Backup nudge triggers at 30 days and respects 7-day snooze
  {
    const day29 = shouldShowBackupNudge({
      todayDate: '2026-12-10',
      lastBackupAt: '2026-11-11', // 29 days ago
      hasExpenses: true,
    });
    const day30 = shouldShowBackupNudge({
      todayDate: '2026-12-10',
      lastBackupAt: '2026-11-10', // 30 days ago
      hasExpenses: true,
    });
    const snoozed = shouldShowBackupNudge({
      todayDate: '2026-12-10',
      lastBackupAt: '2026-11-01',
      backupNudgeSnoozedUntil: '2026-12-15',
      hasExpenses: true,
    });
    const passed = !day29.show && day30.show && !snoozed.show;
    results.push({
      id: 'backup-nudge-rules',
      label: 'Backup nudge stays hidden at 29 days, shows at 30 days, and honors snooze',
      passed,
      expectedSummary: '29d=hide, 30d=show, snoozed=hide',
      actualSummary: `29d=${day29.show ? 'show' : 'hide'}, 30d=${day30.show ? 'show' : 'hide'}, snoozed=${snoozed.show ? 'show' : 'hide'}`,
    });
  }

  return results;
}
