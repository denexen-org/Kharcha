import test from 'node:test';
import assert from 'node:assert/strict';
import { formatInr } from './money';
import {
  formatDisplayDate,
  getBudgetCycleRange,
  getPreviousBudgetCycle,
  getTodayIst,
  isDateInRange,
} from './dates';
import { inferExpenseCategory } from '../lib/parseExpense';

test('formatInr formats Indian grouping and optional decimals accurately', () => {
  assert.equal(formatInr(0), '₹0');
  assert.equal(formatInr(1000), '₹10');
  assert.equal(formatInr(123400), '₹1,234');
  assert.equal(formatInr(12345600), '₹1,23,456');
  assert.equal(formatInr(1250), '₹12.50');
});

test('getTodayIst converts UTC timestamps accurately to India date', () => {
  const lateUtc = new Date('2026-11-26T20:00:00.000Z');
  assert.equal(getTodayIst(lateUtc), '2026-11-27');
  assert.equal(formatDisplayDate('2026-11-27'), 'Fri, 27 Nov 2026');
});

test('getBudgetCycleRange computes calendar and custom cycle boundaries accurately', () => {
  const novCalendar = getBudgetCycleRange('2026-11-27', 1);
  assert.equal(novCalendar.startDate, '2026-11-01');
  assert.equal(novCalendar.endDate, '2026-11-30');
  assert.equal(novCalendar.label, 'Nov 2026');

  const prevOct = getPreviousBudgetCycle(novCalendar);
  assert.equal(prevOct.startDate, '2026-10-01');
  assert.equal(prevOct.endDate, '2026-10-31');

  const customAfter = getBudgetCycleRange('2026-11-27', 5);
  assert.equal(customAfter.startDate, '2026-11-05');
  assert.equal(customAfter.endDate, '2026-12-04');

  const customBefore = getBudgetCycleRange('2026-01-03', 10);
  assert.equal(customBefore.startDate, '2025-12-10');
  assert.equal(customBefore.endDate, '2026-01-09');
  assert.equal(isDateInRange('2026-01-03', customBefore.startDate, customBefore.endDate), true);
  assert.equal(isDateInRange('2025-12-09', customBefore.startDate, customBefore.endDate), false);
});

test('inferExpenseCategory matches seed keywords and falls back to Other', () => {
  assert.equal(inferExpenseCategory('Metro Round Ticket'), 'Transport');
  assert.equal(inferExpenseCategory('Amul Milk'), 'Groceries');
  assert.equal(inferExpenseCategory('Cutting Tea'), 'Snacks & Drinks');
  assert.equal(inferExpenseCategory('Random gadget'), 'Other');
});
