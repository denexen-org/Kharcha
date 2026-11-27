import test from 'node:test';
import assert from 'node:assert/strict';
import { getTodayIst } from '../utils/dates';
import { parseExpense } from './parseExpense';
import { parseBackupJson } from './dataPortability';
import {
  MAX_AMOUNT_PAISE,
  isDateMoreThanOneDayInFuture,
  isValidIsoDate,
  shouldAllowFavoriteTap,
  validateBudgetRupeesInput,
  validateCycleStartDayInput,
  validateExpenseAmountPaise,
} from './validation';

test('India time (Asia/Kolkata) counts 11:55 PM for that day and 12:05 AM for the next day', () => {
  // 2026-11-27 23:55:00 IST === 2026-11-27 18:25:00 UTC
  const lateNightIst = new Date('2026-11-27T18:25:00.000Z');
  assert.equal(getTodayIst(lateNightIst), '2026-11-27');

  // 2026-11-28 00:05:00 IST === 2026-11-27 18:35:00 UTC
  const justAfterMidnightIst = new Date('2026-11-27T18:35:00.000Z');
  assert.equal(getTodayIst(justAfterMidnightIst), '2026-11-28');

  // Year boundary: 2026-12-31 23:59:00 IST vs 2027-01-01 00:01:00 IST
  assert.equal(getTodayIst(new Date('2026-12-31T18:29:00.000Z')), '2026-12-31');
  assert.equal(getTodayIst(new Date('2026-12-31T18:31:00.000Z')), '2027-01-01');
});

test('isValidIsoDate strictly validates real calendar dates', () => {
  assert.equal(isValidIsoDate('2026-11-27'), true);
  assert.equal(isValidIsoDate('2024-02-29'), true); // leap year
  assert.equal(isValidIsoDate('2025-02-29'), false); // non-leap year
  assert.equal(isValidIsoDate('2026-11-31'), false); // Nov has 30 days
  assert.equal(isValidIsoDate('2026-13-01'), false);
  assert.equal(isValidIsoDate('27-11-2026'), false);
  assert.equal(isValidIsoDate(''), false);
});

test('isDateMoreThanOneDayInFuture warns only when date is more than 1 day ahead of IST today', () => {
  const today = '2026-11-27';
  assert.equal(isDateMoreThanOneDayInFuture('2026-11-26', today), false); // yesterday
  assert.equal(isDateMoreThanOneDayInFuture('2026-11-27', today), false); // today
  assert.equal(isDateMoreThanOneDayInFuture('2026-11-28', today), false); // tomorrow (+1 day)
  assert.equal(isDateMoreThanOneDayInFuture('2026-11-29', today), true); // +2 days -> warn
  assert.equal(isDateMoreThanOneDayInFuture('2026-12-05', today), true);
});

test('expense amounts enforce > 0 and <= ₹10,00,000 everywhere', () => {
  assert.notEqual(validateExpenseAmountPaise(0), null);
  assert.notEqual(validateExpenseAmountPaise(-100), null);
  assert.equal(validateExpenseAmountPaise(MAX_AMOUNT_PAISE), null); // ₹10,00,000 exact OK
  assert.notEqual(validateExpenseAmountPaise(MAX_AMOUNT_PAISE + 1), null); // ₹10,00,000.01 rejected

  const okMax = parseExpense('fees 1000000');
  assert.equal(okMax.ok, true);
  if (okMax.ok) {
    assert.equal(okMax.amountPaise, 100_000_000);
    assert.equal(okMax.needsConfirmation, true);
  }

  const tooBig = parseExpense('fees 1000001');
  assert.equal(tooBig.ok, false);
  if (!tooBig.ok) {
    assert.equal(tooBig.reason, 'amount-too-large');
  }

  const hugeAmount = parseExpense('car 2000000000');
  assert.equal(hugeAmount.ok, false);
  if (!hugeAmount.ok) {
    assert.equal(hugeAmount.reason, 'amount-too-large');
  }
});

test('budget and cycle start day validators reject out-of-range inputs cleanly', () => {
  assert.deepEqual(validateBudgetRupeesInput('8180'), { ok: true, paise: 818_000 });
  assert.deepEqual(validateBudgetRupeesInput('0'), { ok: true, paise: 0 });
  assert.equal(validateBudgetRupeesInput('-100').ok, false);
  assert.equal(validateBudgetRupeesInput('1000001').ok, false);
  assert.equal(validateBudgetRupeesInput('abc').ok, false);

  assert.deepEqual(validateCycleStartDayInput(1), { ok: true, day: 1 });
  assert.deepEqual(validateCycleStartDayInput(28), { ok: true, day: 28 });
  assert.equal(validateCycleStartDayInput(0).ok, false);
  assert.equal(validateCycleStartDayInput(29).ok, false);
  assert.equal(validateCycleStartDayInput(5.5).ok, false);
});

test('favorite double-tap guard blocks second tap within 1 second and allows after 1 second', () => {
  const tracker: Record<string, number> = {};
  assert.equal(shouldAllowFavoriteTap(tracker, 'fav-milk', 10_000), true);
  assert.equal(shouldAllowFavoriteTap(tracker, 'fav-milk', 10_500), false); // 500ms later -> blocked
  assert.equal(shouldAllowFavoriteTap(tracker, 'fav-milk', 10_999), false); // 999ms later -> blocked
  assert.equal(shouldAllowFavoriteTap(tracker, 'fav-tea', 10_500), true); // different chip -> allowed
  assert.equal(shouldAllowFavoriteTap(tracker, 'fav-milk', 11_000), true); // 1000ms later -> allowed
});

test('parseBackupJson rejects invalid calendar dates and amounts exceeding ₹10,00,000', () => {
  const payload = JSON.stringify({
    version: 1,
    app: 'kharcha',
    exportedAt: '2026-11-27T10:00:00.000Z',
    settings: {
      monthlyBudgetPaise: 818_000,
      cycleStartDay: 1,
      categories: [{ name: 'Other', hidden: false }],
      favorites: [],
      categoryRules: [],
      learnedCategories: {},
    },
    expenses: [
      { id: 'ok1', date: '2026-11-27', item: 'Milk', amountPaise: 1000, category: 'Groceries' },
      { id: 'badDate', date: '2026-02-30', item: 'Fake', amountPaise: 1000, category: 'Other' },
      { id: 'tooLarge', date: '2026-11-27', item: 'Jet', amountPaise: MAX_AMOUNT_PAISE + 100, category: 'Other' },
      { id: 'futureOne', date: '2026-12-05', item: 'Advance', amountPaise: 5000, category: 'Other' },
    ],
  });

  const parsed = parseBackupJson(payload, '2026-11-27');
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.backup.expenses.length, 2);
    assert.equal(parsed.skippedInvalidExpenses, 2);
    assert.equal(parsed.futureDateCount, 1);
  }
});
